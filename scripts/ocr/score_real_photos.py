"""② 글자 읽기 채점(실제 사진 9장): OCR 결과 폴더 여러 개를 같은 정답으로 채점해 나란히 보여 준다.

출고 정비일지 OCR 후보(PaddleOCR·구글 Vision·네이버 CLOVA)를 같은 잣대로 비교하려는 도구다(2026-12-18 결정).
정답과 채점 방식은 12-18 전처리 시험(preprocess_try.py, 커밋 안 하고 지움)과 똑같이 옮겼다. 그래서 Paddle은 그때 점수
("지금" 25/56)와 같게 나와야 한다.

사진 9장 = 바탕 화면 "실제데이터": 화이트보드 5장(Image, Image (1)~(4)), 종이 정비일지 4장(IMG_1846~1849). 칸은 모두 56개.

채점 방식(서버가 비교하는 방식 Texts.normalize와 같게 빈칸을 지우고 영문은 대문자로 본 뒤):
- 날짜·차량: 그 값이 들어 있는 줄이 있으면 맞음. 한 글자라도 다르면 틀림("794 3105"는 틀림)
- 품명: 모든 줄을 이어 붙인 글에 들어 있으면 맞음("air" / "Spring"처럼 두 줄로 나뉘어도 AI 칸 나누기가 이을 수 있어서)
- 수량: 줄 끝에 그 숫자가 홀로 있으면 맞음. "1거"는 숫자가 맞아 인정, "174"·"27"은 다른 수라 틀림
  구글은 "브레이크 패드앞 2개"처럼 품명과 수량을 한 줄로 주는데, 이것도 줄 끝 숫자라 맞음으로 센다

실행(Git Bash, 저장소 맨 위에서). OCR을 다시 돌리지 않고 결과 JSON만 읽는다:
  /c/devtools/paddleocr-venv-test/Scripts/python.exe scripts/ocr/score_real_photos.py \\
      Paddle=backend/target/ocr-real Google=backend/target/ocr-google
"""
import json
import re
import sys
from collections import Counter
from pathlib import Path

# 2026-12-18 사용자가 확인한 정답. 수량은 (숫자, 그 숫자가 나와야 하는 줄 수)
# "오일필타"·"드라이어필타"는 현장에서 쓴 그대로(필터 아님). 서류에 쓴 글자가 원문이다
BOARD = {"날짜": "2026.12.18", "차량": "79아3105", "품명": ["브레이크패드앞", "오일필타"], "수량": [(2, 1), (1, 1)]}
PAPER_A = {"날짜": "12-04", "차량": "79아3171", "품명": ["airspring", "레벨밸브", "공임"], "수량": [(2, 1), (1, 2)],
           "수량만 따로": True}  # 사진 위쪽에 다른 메모의 "1EA"가 같이 찍혀, 숫자만 따로 있는 줄만 센다
PAPER_B = {"날짜": "2026-12-03", "차량": "3114", "품명": ["에어드라이어카트리지교환", "드라이어필타"], "수량": [(1, 1)]}
ANSWERS = {
    "Image": BOARD, "Image (1)": BOARD, "Image (2)": BOARD, "Image (3)": BOARD, "Image (4)": BOARD,
    "IMG_1846": PAPER_A, "IMG_1848": PAPER_A, "IMG_1847": PAPER_B, "IMG_1849": PAPER_B,
}
# OCR 평균 자신감이 이보다 낮으면 백엔드가 "다시 찍기"로 막는다(ocr.min_confidence_percent 기본값).
# Paddle로 정한 숫자라 다른 OCR에서는 참고로만 본다
PASS_SCORE = 0.86


def squeeze(text):
    """서버가 비교하는 방식(Texts.normalize)과 같게: 빈칸을 지우고 영문을 대문자로"""
    return re.sub(r"\s+", "", text).upper()


def score(answer, texts):
    """맞힌 칸 목록과 틀린 칸 목록. 한 글자라도 다르면 틀림"""
    lines = [squeeze(t) for t in texts]
    joined = "".join(lines)
    ok, bad = [], []
    for key in ("날짜", "차량"):
        (ok if any(squeeze(answer[key]) in l for l in lines) else bad).append(answer[key])
    for name in answer["품명"]:
        (ok if squeeze(name) in joined else bad).append(name)
    before = r"^\W*" if answer.get("수량만 따로") else r"(?<!\d)"
    for number, need in answer["수량"]:
        found = sum(1 for l in lines if re.search(rf"{before}{number}(?!\d)\D{{0,3}}$", l))
        hit = min(found, need)
        ok += [f"수량 {number}"] * hit
        bad += [f"수량 {number}"] * (need - hit)
    return ok, bad


def average_score(lines):
    """paddle_read.average_score와 같은 규칙(글자 없는 줄은 뺌)"""
    read = [l["score"] for l in lines if l["text"].strip()]
    return sum(read) / len(read) if read else 0


def main():
    if len(sys.argv) < 2 or any("=" not in a for a in sys.argv[1:]):
        print(__doc__)
        sys.exit(1)
    folders = [(a.split("=", 1)[0], Path(a.split("=", 1)[1])) for a in sys.argv[1:]]
    totals = {name: [0, 0, 0] for name, _ in folders}  # 맞힘, 전체, 86 통과 장수
    best = [0, 0]  # 칸마다 어느 하나라도 맞힌 수

    for stem, answer in ANSWERS.items():
        print(f"\n=== {stem}")
        hit_any = None
        for name, folder in folders:
            path = folder / (stem + ".json")
            if not path.exists():
                print(f"  [{name}] 결과 없음 ({path})")
                continue
            lines = json.loads(path.read_text(encoding="utf-8"))["lines"]
            ok, bad = score(answer, [l["text"] for l in lines])
            avg = average_score(lines)
            n = len(ok) + len(bad)
            totals[name][0] += len(ok)
            totals[name][1] += n
            totals[name][2] += avg >= PASS_SCORE
            print(f"  [{name}] {len(ok)}/{n}, 자신감 {avg * 100:.0f}%  틀림: {', '.join(bad) or '없음'}")
            # 모두 틀린 칸만 남긴다. "수량 1"처럼 같은 이름의 칸이 두 개인 사진이 있어 개수까지 센다
            hit_any = Counter(bad) if hit_any is None else hit_any & Counter(bad)
        if hit_any is not None:
            n = len(ok) + len(bad)
            best[0] += n - sum(hit_any.values())
            best[1] += n

    print("\n======== 정리: 맞힌 칸/전체, 자신감 86% 넘은 장수(참고)")
    for name, (ok, n, passed) in totals.items():
        print(f"  {name}: {ok}/{n}  통과 {passed}장")
    if len(folders) > 1:
        print(f"  하나라도 맞힌 칸: {best[0]}/{best[1]}")


if __name__ == "__main__":
    main()
