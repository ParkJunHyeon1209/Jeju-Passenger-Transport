"""② 글자 읽기 시험: PaddleOCR로 사진을 읽어 글자·위치·자신감 점수를 사진마다 JSON으로 남긴다.

판독 엔진에 붙이기 전에 OCR이 무엇을 돌려주는지, 흐린 사진에서 어디서부터 틀리는지 보려는 도구다.
운영과 같게 읽으려고, 1600px보다 큰 사진은 정비원 화면처럼 긴 변 1600px로 줄이고 JPEG 85%로 다시 저장한 뒤 읽는다.

실행(Git Bash, 저장소 맨 위에서). 반드시 시험용 환경(paddleocr-venv-test, paddle 3.2.2)으로 켠다.
원래 환경(paddleocr-venv, paddle 3.3.1)은 CPU 가속을 켜면 오류가 난다.
  /c/devtools/paddleocr-venv-test/Scripts/python.exe scripts/ocr/paddle_read.py <결과 폴더> <사진 또는 폴더> [...]

기본값은 2026-12-16에 정한 값(가벼운 글자 찾기 모델, 줄 뒤집기 끔, CPU 가속 켬)이다. 다른 값으로 시험하려면 앞에 붙인다:
  OCR_DET=server OCR_LINE_ORI=1 OCR_MKLDNN=0 /c/devtools/paddleocr-venv-test/Scripts/python.exe scripts/ocr/paddle_read.py ...
"""
import json
import os
import sys
import time
from pathlib import Path

# 모델은 미리 받아 둔 폴더에서 읽는다(매번 인터넷에서 받지 않게)
os.environ.setdefault("PADDLE_PDX_CACHE_HOME", r"C:\devtools\paddleocr-models")
os.environ.setdefault("PADDLE_PDX_DISABLE_MODEL_SOURCE_CHECK", "True")

import cv2  # noqa: E402
from paddleocr import PaddleOCR  # noqa: E402

MAX_SIDE = 1600  # 정비원 화면과 같은 크기(frontend/src/lib/image.ts, PhotoQuality.MAX_SIDE)
# CPU 가속(oneDNN). 켜면 약 3배 빠르다(정밀용 모델 장당 32~43초 → 13~15초). 시험용 환경에서만 켤 수 있다
MKLDNN = os.environ.get("OCR_MKLDNN", "1") == "1"
# 글자 찾기 모델: mobile(가벼움) 또는 server(정밀). 2026-12-16 mobile로 정함: 120장 정확도는 88.1% 대 88.3%로 같고
# 장당 2.5초 대 13.6초. server는 10px쯤 되는 칸선·점을 "I"·"1"로 읽은 줄이 섞여 평균 자신감이 낮게 나온다
DET = os.environ.get("OCR_DET", "mobile")
if DET not in ("server", "mobile"):
    sys.exit("OCR_DET는 server 또는 mobile")


def as_uploaded(path: Path):
    """정비원 화면이 올리는 모양으로: 긴 변 1600px로 줄이고 JPEG 85%. 작은 사진은 키우지 않는다"""
    img = cv2.imdecode(_read_bytes(path), cv2.IMREAD_COLOR)
    h, w = img.shape[:2]
    scale = min(1.0, MAX_SIDE / max(w, h))
    if scale < 1.0:
        img = cv2.resize(img, (round(w * scale), round(h * scale)), interpolation=cv2.INTER_LINEAR)
    ok, buf = cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, 85])
    return cv2.imdecode(buf, cv2.IMREAD_COLOR)


def _read_bytes(path: Path):
    # 한글 경로는 cv2.imread가 못 읽어서 바이트로 읽는다
    import numpy as np
    return np.frombuffer(path.read_bytes(), dtype=np.uint8)


def photos(args):
    for a in args:
        p = Path(a)
        if p.is_dir():
            yield from sorted(x for x in p.iterdir() if x.suffix.lower() in (".jpg", ".jpeg", ".png"))
        else:
            yield p


def make_ocr():
    """PaddleOCR 준비(모델을 읽어 올림). 몇 초 걸리므로 한 번만 만들어 계속 쓴다(ocr_server.py도 이걸 쓴다)"""
    started = time.time()
    ocr = PaddleOCR(
        lang="korean",
        text_detection_model_name=f"PP-OCRv5_{DET}_det",
        text_recognition_model_name="korean_PP-OCRv5_mobile_rec",
        use_doc_orientation_classify=True,  # 옆으로·거꾸로 찍힌 사진을 바로 세워 읽는다
        use_doc_unwarping=False,
        # 글자 줄마다 거꾸로인지 보고 뒤집는 단계. 기본은 끔: 켜면 003번 단가 "61,200"을 거꾸로 보고 "00'19"로 읽었다.
        # 사진 전체가 90·180·270도 돌아간 것은 위의 사진 방향 맞추기(use_doc_orientation_classify)가 따로 바로 세운다
        use_textline_orientation=os.environ.get("OCR_LINE_ORI", "0") == "1",
        # CPU 가속(oneDNN). PaddlePaddle 3.3.1에서는 이 검출 모델이 NotImplementedError를 내서 기본은 끈다.
        # 다른 버전 환경에서 켜 보려면 OCR_MKLDNN=1
        enable_mkldnn=MKLDNN,
    )
    import paddle
    print(f"PaddlePaddle {paddle.__version__}, 글자 찾기 {DET}, CPU 가속 {'켬' if MKLDNN else '끔'}, "
          f"모델 준비 {time.time() - started:.1f}초")
    return ocr


def read_lines(ocr, img):
    """사진 한 장을 읽어 글자 줄 목록(글자·자신감·위치 [x1,y1,x2,y2])을 위에서 아래, 왼쪽에서 오른쪽 순서로 돌려준다"""
    res = ocr.predict(img)[0]
    data = res.json.get("res", res.json)
    lines = []
    for text, score, box in zip(data["rec_texts"], data["rec_scores"], data["rec_boxes"]):
        x1, y1, x2, y2 = [int(v) for v in box]
        lines.append({"text": text, "score": round(float(score), 3), "box": [x1, y1, x2, y2]})
    lines.sort(key=lambda l: (round(l["box"][1] / 15), l["box"][0]))
    return lines


def main():
    if len(sys.argv) < 3:
        print(__doc__)
        sys.exit(1)
    out_dir = Path(sys.argv[1])
    out_dir.mkdir(parents=True, exist_ok=True)
    ocr = make_ocr()

    for path in photos(sys.argv[2:]):
        t = time.time()
        img = as_uploaded(path)
        lines = read_lines(ocr, img)
        seconds = round(time.time() - t, 2)
        # 사진 크기: 글자가 사진 가장자리에 붙었는지(잘림) 보려고 남긴다
        result = {"file": path.name, "seconds": seconds, "size": [img.shape[1], img.shape[0]], "lines": lines}
        (out_dir / (path.stem + ".json")).write_text(json.dumps(result, ensure_ascii=False, indent=1), encoding="utf-8")

        scores = [l["score"] for l in lines]
        avg = sum(scores) / len(scores) if scores else 0
        print(f"\n=== {path.name}  ({seconds}초, {len(lines)}줄, 평균 자신감 {avg:.2f})")
        for l in lines:
            print(f"  {l['score']:.2f}  {l['text']}")


if __name__ == "__main__":
    main()
