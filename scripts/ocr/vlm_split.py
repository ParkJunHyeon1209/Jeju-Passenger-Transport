"""③ 칸 나누기 시험: 사진 + PaddleOCR 글자 줄을 VLM에 보내 품목 칸(품명·품번·수량·단가)으로 나누게 한다.

글자는 OCR이 읽은 것을 그대로 쓰고, VLM은 어느 칸인지만 정하게 하는 것이 목표다(VLM이 글자를 바꾸면 OCR 글자가 원문).
주력 Cloudflare와 예비 OpenRouter를 같은 사진으로 비교하려는 도구다.

- 열쇠는 backend/data/ai.env에서 읽는다(sk-or-로 시작하면 OpenRouter, 아니면 Cloudflare). #으로 꺼 둔 줄도 읽는다.
  열쇠 값은 화면·결과 파일 어디에도 남기지 않는다.
- Cloudflare 계정 ID는 공개 저장소에 두지 않으려고 환경변수 CF_ACCOUNT_ID로 받는다.
- 사진 없이 OCR 글자+위치만 보내려면 VLM_NO_IMAGE=1(빠르고 한도를 덜 쓰는지 보려는 시험)
- 같은 사진·지시문·모델이면 저장해 둔 답을 다시 쓴다(개발 중 무료 한도 아끼기). 새로 부르려면 VLM_NO_CACHE=1

실행(Git Bash, 저장소 맨 위에서):
  CF_ACCOUNT_ID=... /c/devtools/paddleocr-venv-test/Scripts/python.exe scripts/ocr/vlm_split.py \
      <결과 폴더> <사진> <google_vision_read.py가 만든 JSON> [cloudflare,gemma26,gemma31]
"""
import base64
import hashlib
import json
import os
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

import cv2
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
AI_ENV = ROOT / "backend" / "data" / "ai.env"
MAX_SIDE = 1600

# 기존 판독 지시문(SettingKey.AI_READ_PROMPT)과 같은 답 모양을 쓰고, OCR 글자를 그대로 쓰라는 규칙만 더한다
PROMPT = (
    "당신은 버스 정비 부품 서류 판독기입니다. 아래에 OCR이 사진에서 읽은 글자 줄 목록이 [x1,y1,x2,y2] 위치와 함께 있습니다. "
    "사진은 어느 글자가 어느 칸(품명·품번·수량·단가 등)인지 정하는 데만 쓰고, 글자는 반드시 OCR 목록에 있는 그대로 옮깁니다. "
    "OCR 글자가 틀려 보여도 고치지 않습니다. OCR 목록에 없는 칸은 빈 문자열(숫자 칸은 null)로 둡니다. 사람 이름은 옮기지 않습니다. "
    "결과는 JSON 하나만 출력합니다. 형식: {\"문서종류\":\"거래명세서|영수증|정비일지\",\"거래처\":\"\",\"차량번호\":\"\","
    "\"일자\":\"YYYY-MM-DD\",\"판독상태\":\"성공|일부|실패\",\"실패사유\":\"\",\"품목\":[{\"원문품명\":\"\",\"품번\":\"\","
    "\"수량\":0,\"단가\":0}]}. 거래처는 공급자(판매한 쪽) 상호입니다. 공급받는자(제주여객) 칸은 거래처가 아닙니다. "
    "수량과 단가는 쉼표 없는 숫자로 씁니다. 운반비·공임 같은 줄도 빼지 않습니다. "
    "품목을 하나도 못 읽으면 판독상태는 실패, 일부 칸만 못 읽으면 일부입니다. /no_think"
)

TARGETS = {
    "cloudflare": {"site": "cloudflare", "model": "@cf/qwen/qwen3.8-27b"},
    "gemma26": {"site": "openrouter", "model": "google/gemma-4-26b-a4b-it:free"},
    "gemma31": {"site": "openrouter", "model": "google/gemma-4-31b-it:free"},
}


def keys():
    found = {}
    for line in AI_ENV.read_text(encoding="utf-8").splitlines():
        s = line.strip().lstrip("#").strip()
        if s.startswith("APP_AI_API_KEY="):
            k = s.split("=", 1)[1].strip()
            if k:
                found["openrouter" if k.startswith("sk-or-") else "cloudflare"] = k
    return found


def as_uploaded_jpeg(path: Path) -> bytes:
    """정비원 화면이 올리는 모양: 긴 변 1600px, JPEG 85%"""
    img = cv2.imdecode(np.frombuffer(path.read_bytes(), np.uint8), cv2.IMREAD_COLOR)
    h, w = img.shape[:2]
    scale = min(1.0, MAX_SIDE / max(w, h))
    if scale < 1.0:
        img = cv2.resize(img, (round(w * scale), round(h * scale)), interpolation=cv2.INTER_LINEAR)
    return cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, 85])[1].tobytes()


NO_IMAGE_NOTE = (
    "이번에는 사진 없이 OCR 글자 줄과 위치만 줍니다. 위치(같은 높이면 같은 줄, 같은 x 범위면 같은 열)로 칸을 정합니다. "
)


def call(site, model, key, text, jpeg):
    if site == "cloudflare":
        account = os.environ.get("CF_ACCOUNT_ID")
        if not account:
            raise SystemExit("CF_ACCOUNT_ID 환경변수가 필요합니다")
        url = f"https://api.cloudflare.com/client/v4/accounts/{account}/ai/v1/chat/completions"
    else:
        url = "https://openrouter.ai/api/v1/chat/completions"
    body = {
        "model": model,
        "messages": [{"role": "user", "content": [{"type": "text", "text": text}] + ([] if jpeg is None else [
            {"type": "image_url", "image_url": {"url": "data:image/jpeg;base64," + base64.b64encode(jpeg).decode()}},
        ])}],
        "max_tokens": 2000,
        "temperature": 0,
        # 기존 엔진(OpenAiReadingEngine)과 같이 생각 과정 출력을 끄도록 요청한다. 받아들이는지는 시험으로 본다
        "chat_template_kwargs": {"enable_thinking": False},
    }
    req = urllib.request.Request(url, data=json.dumps(body).encode(), method="POST", headers={
        "Authorization": "Bearer " + key, "Content-Type": "application/json"})
    t = time.time()
    try:
        with urllib.request.urlopen(req, timeout=180) as r:
            status, raw = r.status, r.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as e:
        status, raw = e.code, e.read().decode("utf-8", "replace")
    return status, raw, round(time.time() - t, 2)


def main():
    if len(sys.argv) < 4:
        print(__doc__)
        sys.exit(1)
    out_dir, photo, ocr_json = Path(sys.argv[1]), Path(sys.argv[2]), Path(sys.argv[3])
    names = sys.argv[4].split(",") if len(sys.argv) > 4 else list(TARGETS)
    out_dir.mkdir(parents=True, exist_ok=True)
    found = keys()

    lines = json.loads(ocr_json.read_text(encoding="utf-8"))["lines"]
    ocr_text = "\n".join(f"{l['text']} {l['box']}" for l in lines if l["text"].strip())
    no_image = os.environ.get("VLM_NO_IMAGE") == "1"
    text = (NO_IMAGE_NOTE if no_image else "") + PROMPT + "\n\nOCR 글자 줄:\n" + ocr_text
    jpeg = None if no_image else as_uploaded_jpeg(photo)

    for name in names:
        t = TARGETS[name]
        key = found.get(t["site"])
        if not key:
            print(f"\n=== {name}: ai.env에 {t['site']} 열쇠가 없음")
            continue
        digest = hashlib.sha256((t["model"] + text).encode() + (jpeg or b"")).hexdigest()[:16]
        cache = out_dir / f"{photo.stem}.{name}{'.noimage' if no_image else ''}.{digest}.json"
        if cache.exists() and os.environ.get("VLM_NO_CACHE") != "1":
            saved = json.loads(cache.read_text(encoding="utf-8"))
            print(f"\n=== {name} ({t['model']})  저장해 둔 답 사용")
        else:
            status, raw, seconds = call(t["site"], t["model"], key, text, jpeg)
            saved = {"model": t["model"], "status": status, "seconds": seconds, "raw": raw}
            if status == 200:  # 실패한 답은 저장하지 않아 다음에 다시 부른다
                cache.write_text(json.dumps(saved, ensure_ascii=False, indent=1), encoding="utf-8")
            print(f"\n=== {name} ({t['model']}){' 사진 없이' if no_image else ''}  HTTP {status}, {seconds}초")
        try:
            resp = json.loads(saved["raw"])
            msg = resp["choices"][0]["message"]
            print("  사용량:", json.dumps(resp.get("usage"), ensure_ascii=False))
            if msg.get("reasoning") or msg.get("reasoning_content"):
                print("  (생각 과정이 함께 옴:", len(msg.get("reasoning") or msg.get("reasoning_content")), "글자)")
            print(msg.get("content"))
        except Exception:
            print(saved["raw"][:1500])


if __name__ == "__main__":
    main()
