"""② 글자 읽기 채점: OCR 결과(google_vision_read.py, 예전 paddle_read.py)를 정답지와 맞춰 "서류에 쓴 값을 글자로 읽어 냈나"를 센다.

OCR은 칸을 모르므로 "정답 값이 OCR 글자 줄 안에 그대로 있나"까지만 본다(칸이 맞는지는 ③ VLM 채점에서).
- 보는 값: 품명·품번·단가·금액(서류에 쓴 그대로. 누락 조건으로 비어 있는 칸은 빼고 센다)
- 수량은 1·4처럼 짧아 아무 줄에나 들어 있어서 여기서는 세지 않는다
- 띄어쓰기·쉼표·"원"은 무시하고 비교한다
흐림 기준을 정하려고, 사진마다 선명도(backend/target/sharpness-survey.csv)와 평균 자신감을 나란히 둔다.
일부러 나쁘게 만든 사진(…_선명도NN, _밝기NN, _긴변NNN, _회전NN, _잘림오른쪽NN, _잘림아래NN)은 원본 번호의 정답으로 채점하고,
따로 종류별로 묶어 보여 준다. 선명도는 파일 이름의 숫자를 쓴다.
"가장자리 글자"는 사진 끝 3px 안에 닿은 글자 줄 수다(잘림을 OCR 결과로 알아챌 수 있는지 보려는 값).

실행(Git Bash, 저장소 맨 위에서):
  /c/devtools/paddleocr-venv-test/Scripts/python.exe scripts/ocr/score_ocr.py <정답지.xlsx> <OCR 결과 폴더> [...]
"""
import csv
import json
import re
import sys
import zipfile
import xml.etree.ElementTree as ET
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SURVEY = ROOT / "backend" / "target" / "sharpness-survey.csv"
NS = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
REL = "{http://schemas.openxmlformats.org/officeDocument/2006/relationships}id"


def sheets(xlsx):
    """엑셀을 추가 설치 없이 읽는다: 시트 이름 → [{머리글: 값}]"""
    z = zipfile.ZipFile(xlsx)
    shared = []
    if "xl/sharedStrings.xml" in z.namelist():
        for si in ET.fromstring(z.read("xl/sharedStrings.xml")).findall("m:si", NS):
            shared.append("".join(t.text or "" for t in si.iter("{%s}t" % NS["m"])))
    rels = {r.get("Id"): r.get("Target") for r in ET.fromstring(z.read("xl/_rels/workbook.xml.rels"))}
    out = {}
    for s in ET.fromstring(z.read("xl/workbook.xml")).find("m:sheets", NS):
        target = rels[s.get(REL)].lstrip("/")
        target = target if target.startswith("xl/") else "xl/" + target
        rows = []
        for r in ET.fromstring(z.read(target)).findall(".//m:row", NS):
            row = {}
            for c in r.findall("m:c", NS):
                col = re.match(r"[A-Z]+", c.get("r")).group()
                v = c.find("m:v", NS)
                x = v.text if v is not None else "".join(i.text or "" for i in c.iter("{%s}t" % NS["m"]))
                if c.get("t") == "s" and x:
                    x = shared[int(x)]
                row[col] = (x or "").strip()
            rows.append(row)
        if rows:
            head = rows[0]
            out[s.get("name")] = [{head[k]: v for k, v in r.items() if k in head} for r in rows[1:]]
    return out


def norm(s):
    s = re.sub(r"[\s,]", "", str(s))
    return re.sub(r"\.0$", "", s)


def main():
    if len(sys.argv) < 3:
        print(__doc__)
        sys.exit(1)
    book = sheets(sys.argv[1])
    docs = {r["번호"]: r for r in book["서류 목록"]}
    items = defaultdict(list)
    for r in book["품목 정답"]:
        items[r["번호"]].append(r)
    sharp = {}
    if SURVEY.exists():
        with SURVEY.open(encoding="utf-8-sig") as f:
            sharp = {r["번호"]: float(r["선명도"]) for r in csv.DictReader(f)}

    for folder in sys.argv[2:]:
        folder = Path(folder)
        rows = []
        for f in sorted(folder.glob("*.json")):
            res = json.loads(f.read_text(encoding="utf-8"))
            no = f.stem[:3]
            m = re.search(r"_(선명도|밝기|긴변|회전|잘림오른쪽|잘림아래)(\d+)$", f.stem)
            kind = m.group(1) if m else None
            cond = ("만든 흐림" if kind == "선명도" else f"만든 {kind}" if kind else docs[no]["조건"])
            s = float(m.group(2)) if kind == "선명도" else sharp.get(no)
            edge = None
            if "size" in res:
                w, h = res["size"]
                edge = sum(1 for l in res["lines"] if l["text"].strip() and (
                    l["box"][0] <= 3 or l["box"][1] <= 3 or l["box"][2] >= w - 3 or l["box"][3] >= h - 3))
            texts = [l["text"] for l in res["lines"]]
            joined = norm("".join(texts)).replace("원", "")
            scores = [l["score"] for l in res["lines"] if l["text"].strip()]  # 글자 없는 줄은 뺀다(paddle_read.average_score와 같게)
            avg = sum(scores) / len(scores) if scores else 0
            hit, total, miss = 0, 0, []
            for it in items[no]:
                for label, key in (("품명", "서류에 쓴 품명"), ("품번", "품번"), ("단가", "서류 단가"), ("금액", "서류 금액")):
                    want = norm(it.get(key, ""))
                    if not want:
                        continue
                    total += 1
                    if want in joined:
                        hit += 1
                    else:
                        miss.append(f"{it['줄']}줄 {label} {it.get(key)}")
            rows.append({"file": f.stem, "cond": cond, "kind": kind, "value": int(m.group(2)) if m else None, "edge": edge,
                         "sharp": s, "avg": avg, "sec": res["seconds"],
                         "hit": hit, "total": total, "miss": miss})

        out_csv = folder.with_name(folder.name + "-score.csv")
        with out_csv.open("w", encoding="utf-8-sig", newline="") as f:
            w = csv.writer(f)
            w.writerow(["파일", "조건", "바꾼 값", "선명도", "평균 자신감", "초", "맞힘", "전체", "가장자리 글자", "못 찾은 값"])
            for r in sorted(rows, key=lambda r: (r["sharp"] is None, r["sharp"] or 0)):
                w.writerow([r["file"], r["cond"], r["value"], r["sharp"], f"{r['avg']:.3f}", r["sec"], r["hit"], r["total"],
                            r["edge"], " / ".join(r["miss"])])

        print(f"\n########## {folder.name}  (결과 {out_csv.name})")
        by = defaultdict(list)
        for r in rows:
            by[r["cond"]].append(r)
        print(f"{'조건':<10}{'장':>4}{'맞힌 비율':>10}{'다 맞은 장':>10}{'평균 자신감(최저)':>18}{'장당 초':>8}")
        for cond, rs in by.items():
            h, t = sum(r["hit"] for r in rs), sum(r["total"] for r in rs)
            full = sum(1 for r in rs if r["hit"] == r["total"])
            print(f"{cond:<10}{len(rs):>4}{h / t * 100 if t else 0:>9.1f}%{full:>8}/{len(rs):<3}"
                  f"{sum(r['avg'] for r in rs) / len(rs):>10.2f} ({min(r['avg'] for r in rs):.2f})"
                  f"{sum(r['sec'] for r in rs) / len(rs):>8.1f}")
        h, t = sum(r["hit"] for r in rows), sum(r["total"] for r in rows)
        print(f"{'전체':<10}{len(rows):>4}{h / t * 100:>9.1f}%   장당 {sum(r['sec'] for r in rows) / len(rows):.1f}초")

        made = [r for r in rows if r["kind"] and r["kind"] != "선명도"]
        for kind in dict.fromkeys(r["kind"] for r in made):
            print(f"\n만든 사진: {kind} (원본 4장 기준, 값 순)")
            for r in sorted((r for r in made if r["kind"] == kind), key=lambda r: (-r["value"] if kind in ("밝기", "긴변") else r["value"], r["file"])):
                print(f"  {r['value']:>5}  자신감 {r['avg']:.2f}  {r['hit']:>2}/{r['total']:<2} 가장자리 {r['edge']}  {r['file']}")

        print("\n선명도 낮은 순(80 아래):")
        for r in sorted((r for r in rows if r["sharp"] is not None and r["sharp"] < 80), key=lambda r: r["sharp"]):
            print(f"  {r['sharp']:>6.1f}  자신감 {r['avg']:.2f}  {r['hit']:>2}/{r['total']:<2} {r['cond']:<6} {r['file']}")


if __name__ == "__main__":
    main()
