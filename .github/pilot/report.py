import csv
import json
import sys
from pathlib import Path

if len(sys.argv)>1:
    i=int(sys.argv[1])
    p=Path(f"results/{i}")
    p.mkdir(parents=True,exist_ok=True)
    for name in ["status","candidates","signals","plan"]:
        (p/(name+".csv")).write_bytes(Path("output",name+".csv").read_bytes())
    stats=json.loads(Path("output/progress.json").read_text())
    for ext in ['zip','json']:
        stats[ext]=sum(f.stat().st_size for f in Path("cache").glob("*."+ext))
    (p/"stats.json").write_text(json.dumps(stats))
    sys.exit()

dest=Path("report")
dest.mkdir(exist_ok=True)
codes=Path(".github/pilot/codes.txt").read_text().split()
assert len(set(codes))==len(codes)==50
stats=[json.loads(Path("results",str(i),"stats.json").read_text()) for i in range(10)]
for name in ["status","candidates","signals","plan"]:
    rows=[]
    for i in range(10):
        with Path("results",str(i),name+".csv").open(encoding="utf-8-sig",newline="") as f:
            reader=csv.reader(f)
            header=next(reader)
            rows.extend(reader)
    if name=="status":
        assert [r[0] for r in rows]==codes
        status=rows
        for r in rows:
            print(*r[:4],r[6],r[9])
    elif name!="plan":
        assert len(rows)==sum(int(r[6 if name=="candidates" else 9] or 0) for r in status)
    with (dest/(name+".csv")).open("w",encoding="utf-8-sig",newline="") as f:
        w=csv.writer(f)
        w.writerow(header)
        w.writerows(rows)
total={key:sum(s[key] for s in stats) for key in ("zip","json","completed","failed","pending","http_requests")}
total["candidates"]=sum(int(r[6] or 0) for r in status)
total["signals"]=sum(int(r[9] or 0) for r in status)
total["no_candidates"]=sum(r[3]=="no_candidates" for r in status)
print(json.dumps(total))
(dest/"summary.json").write_text(json.dumps(total,indent=2))
(dest/"읽어주세요.txt").write_text("status.csv에서 각 기업의 원문과 검토 사유를 확인하세요. 후보 0은 표에서 자동으로 찾지 못한 경우, 빈칸은 미처리 또는 오류입니다. candidates.csv는 검토 전 사업 후보, signals.csv는 지표 이름입니다. 수치나 투자 전망으로 확정하지 마세요. 종목코드와 접수번호는 텍스트로 가져오세요.",encoding="utf-8-sig")
