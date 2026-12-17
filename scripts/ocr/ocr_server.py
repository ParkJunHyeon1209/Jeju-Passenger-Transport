"""작은 OCR 서버: 백엔드(Java)가 사진을 보내면 PaddleOCR로 읽은 글자 줄을 JSON으로 돌려준다.

PaddleOCR은 Python이고 모델을 올리는 데 몇 초 걸려서, 항상 켜 둔 이 서버가 모델을 한 번만 올려 두고 계속 쓴다.
백엔드 설정 ocr.base_url(예: http://127.0.0.1:8866)이 이 서버를 가리키면 판독 때 OCR을 먼저 거친다.
비어 있으면 백엔드는 OCR 없이 VLM에 사진만 보낸다(예전 방식).

- POST /ocr  : 본문 = 사진 바이트(JPEG·PNG). 답 = {"seconds", "size":[w,h], "avgScore", "lines":[{"text","score","box"}]}
               요청 머리글 X-Min-Confidence-Percent(예: 86)보다 평균 자신감이 낮으면 사진을 돌려 다시 읽는다(최대 네 방향)
- GET /health: 살아 있는지
- 같은 컴퓨터(127.0.0.1)에서만 받는다. 회사 서류가 밖으로 나가지 않게.
- 한 번에 한 장씩 읽는다(PaddleOCR은 여러 장을 동시에 읽게 만들어져 있지 않다). 백엔드 판독 동시 처리 수가 커도 줄을 서서 읽는다.

실행(Git Bash, 저장소 맨 위에서). 반드시 시험용 환경(paddleocr-venv-test)으로 켠다(원래 환경은 CPU 가속에서 오류):
  /c/devtools/paddleocr-venv-test/Scripts/python.exe scripts/ocr/ocr_server.py [포트]
기본값은 가벼운 글자 찾기 모델·줄 뒤집기 끔·CPU 가속 켬(2026-12-16 결정, paddle_read.py 참고).
백엔드의 "글자 못 읽음" 기준(ocr.min_confidence_percent 86)은 이 기본값으로 정한 숫자라, 모델을 바꾸면 기준도 다시 봐야 한다.
"""
import json
import sys
import time
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

import cv2
import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parent))
from paddle_read import MAX_SIDE, MIN_SCORE, average_score, make_ocr, read_lines  # noqa: E402

MAX_BYTES = 20 * 1024 * 1024  # 사진 한 장 최대 크기(백엔드 업로드 한도보다 넉넉히)
OCR = None


def decode(body: bytes):
    img = cv2.imdecode(np.frombuffer(body, np.uint8), cv2.IMREAD_COLOR)
    if img is None:
        return None
    h, w = img.shape[:2]
    scale = min(1.0, MAX_SIDE / max(w, h))  # 큰 사진이 오면 정비원 화면과 같은 크기로(보통은 이미 1600px 이하)
    if scale < 1.0:
        img = cv2.resize(img, (round(w * scale), round(h * scale)), interpolation=cv2.INTER_AREA)
    return img


class Handler(BaseHTTPRequestHandler):
    def _send(self, status, payload):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _min_score(self):
        """백엔드가 보낸 "글자 못 읽음" 기준(%). 관리자가 설정을 바꾸면 돌려 읽는 기준도 함께 바뀌게 한다. 없으면 기본값"""
        try:
            return int(self.headers.get("X-Min-Confidence-Percent")) / 100
        except (TypeError, ValueError):
            return MIN_SCORE

    def do_GET(self):
        if self.path == "/health":
            self._send(200, {"ok": True})
        else:
            self._send(404, {"error": "없는 주소"})

    def do_POST(self):
        if self.path != "/ocr":
            self._send(404, {"error": "없는 주소"})
            return
        length = int(self.headers.get("Content-Length") or 0)
        if length <= 0 or length > MAX_BYTES:
            self._send(400, {"error": "사진이 없거나 너무 큽니다"})
            return
        img = decode(self.rfile.read(length))
        if img is None:
            self._send(400, {"error": "사진을 열지 못했습니다"})
            return
        t = time.time()
        try:
            lines = read_lines(OCR, img, self._min_score())
        except Exception as e:  # 오류를 숨기지 않고 백엔드에 돌려준다(백엔드가 판독 실패로 남김)
            self._send(500, {"error": f"OCR 오류: {e}"})
            return
        self._send(200, {
            "seconds": round(time.time() - t, 2),
            "size": [img.shape[1], img.shape[0]],
            "avgScore": round(average_score([l["text"] for l in lines], [l["score"] for l in lines]), 3),
            "lines": lines,
        })

    def log_message(self, fmt, *args):  # 요청마다 한 줄만
        sys.stderr.write("%s %s\n" % (self.log_date_time_string(), fmt % args))


def main():
    global OCR
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8866
    OCR = make_ocr()
    server = HTTPServer(("127.0.0.1", port), Handler)
    print(f"OCR 서버 준비됨: http://127.0.0.1:{port}  (POST /ocr, GET /health)", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
