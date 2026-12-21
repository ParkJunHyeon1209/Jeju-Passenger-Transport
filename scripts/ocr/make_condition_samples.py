"""사진 상태 기준(어두움·저해상도·회전·잘림)을 정하려고, 정상 사진을 일부러 나쁘게 만든다.

120장 시험 사진에는 이런 사진이 없어서 만든다. 만든 사진은 실제 사진과 다를 수 있으니(어두운 사진의 잡티 등)
기준은 만든 사진으로 대략 잡고, 실제 사진이 생기면 다시 본다.
파일 이름 끝에 _밝기NN, _긴변NNN, _회전NN, _잘림오른쪽NN 처럼 무엇을 얼마나 바꿨는지 붙인다(score_ocr.py가 읽는다).

실행(Git Bash, 저장소 맨 위에서):
  /c/devtools/paddleocr-venv-test/Scripts/python.exe scripts/ocr/make_condition_samples.py <결과 폴더> <사진> [...]
  (Python 환경 만들기는 npm run setup, docs/local-dev.md "3. OCR과 구글 Vision")

경계를 더 촘촘히 볼 때는 만들 조건과 밝기 목표를 고를 수 있다(2026-12-16, 어두움 경계 25~40 사이 확인용):
  COND_KINDS=밝기 COND_BRIGHTNESS=50,45,35,30 .../python.exe scripts/ocr/make_condition_samples.py ...
  COND_KINDS=긴변 COND_SIDES=750,700,650,550,500 .../python.exe scripts/ocr/make_condition_samples.py ...
"""
import os
import sys
from pathlib import Path

import cv2
import numpy as np

MAX_SIDE = 1600
KINDS = os.environ.get("COND_KINDS", "밝기,긴변,회전,잘림").split(",")
BRIGHTNESS = [int(v) for v in os.environ.get("COND_BRIGHTNESS", "120,90,60,40,25").split(",")]
SIDES = [int(v) for v in os.environ.get("COND_SIDES", "1200,1000,800,600,400").split(",")]


def load(path: Path):
    img = cv2.imdecode(np.frombuffer(path.read_bytes(), np.uint8), cv2.IMREAD_COLOR)
    h, w = img.shape[:2]
    scale = min(1.0, MAX_SIDE / max(w, h))
    if scale < 1.0:  # 정비원 화면이 올리는 크기로 먼저 맞춘다
        img = cv2.resize(img, (round(w * scale), round(h * scale)), interpolation=cv2.INTER_AREA)
    return img


def brightness(img):
    """밝기 = 흑백으로 바꾼 뒤 픽셀 평균(0 검정 ~ 255 흰색)"""
    return float(cv2.cvtColor(img, cv2.COLOR_BGR2GRAY).mean())


def save(out: Path, img):
    out.write_bytes(cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, 85])[1].tobytes())


def main():
    if len(sys.argv) < 3:
        print(__doc__)
        sys.exit(1)
    out_dir = Path(sys.argv[1])
    out_dir.mkdir(parents=True, exist_ok=True)
    for src in map(Path, sys.argv[2:]):
        img = load(src)
        stem = src.stem
        base = brightness(img)
        print(f"{src.name}: 원본 밝기 {base:.0f}, 크기 {img.shape[1]}x{img.shape[0]}")

        # 어두움: 밝기 평균을 목표값으로 낮춘다. 어두운 사진은 잡티가 생기므로 약한 잡티도 섞는다
        rng = np.random.default_rng(0)
        for target in (BRIGHTNESS if "밝기" in KINDS else []):
            dark = img.astype(np.float32) * (target / base)
            dark += rng.normal(0, 3 + (120 - target) / 15, dark.shape)
            dark = np.clip(dark, 0, 255).astype(np.uint8)
            save(out_dir / f"{stem}_밝기{round(brightness(dark))}.jpg", dark)

        # 저해상도: 긴 변을 줄인다(작은 사진이 올라온 경우)
        h, w = img.shape[:2]
        for side in (SIDES if "긴변" in KINDS else ()):
            s = side / max(w, h)
            save(out_dir / f"{stem}_긴변{side}.jpg", cv2.resize(img, (round(w * s), round(h * s)), interpolation=cv2.INTER_AREA))

        # 회전: 옆으로·거꾸로 찍힌 사진(사진 방향 바로 세우기 모델이 고치는지 본다)
        for deg, code in (((90, cv2.ROTATE_90_CLOCKWISE), (180, cv2.ROTATE_180), (270, cv2.ROTATE_90_COUNTERCLOCKWISE))
                          if "회전" in KINDS else ()):
            save(out_dir / f"{stem}_회전{deg}.jpg", cv2.rotate(img, code))

        # 잘림: 오른쪽(금액 칸)이나 아래쪽(합계·마지막 줄)이 사진 밖으로 나간 경우
        for pct in ((10, 20, 30) if "잘림" in KINDS else ()):
            save(out_dir / f"{stem}_잘림오른쪽{pct}.jpg", img[:, : round(w * (1 - pct / 100))])
            save(out_dir / f"{stem}_잘림아래{pct}.jpg", img[: round(h * (1 - pct / 100)), :])


if __name__ == "__main__":
    main()
