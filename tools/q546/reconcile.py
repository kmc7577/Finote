"""Join internal rights ledgers. The resulting table is not a distribution license."""
from pathlib import Path
import sys
from inventory import parts, read, require, save
from collections import Counter

def reconcile(ledger,folder,target):
    questions=read(ledger)
    tables={x["표코드"]:x for x in read(folder/"ecos/tables.csv")}
    registry={x["자료키"]:x for x in read(folder/"rights/rights.csv")}
    extra=read(folder/"rights/directions.csv")
    items={(r["문항ID"],r["방향"]):r for r in extra}
    require(len(items)==len(extra),"duplicate supplemental entry")
    companies={x["코드"]:x for x in read(folder/"audit/companies.csv")}
    require(len(companies)==200,"missing company")
    out=[]
    ids=set()
    for q in questions:
        c=q["종목코드"]
        qid=q["문항ID"]
        require(qid not in ids and companies[c]["기업"]==q["기업"],"id or company mismatch")
        ids.add(qid)
        for side in ("상승","하락"):
            flags=[]
            labels=[]
            t=parts(q[side+"표"])
            ecos=sorted(k for k in t if not k.startswith("OECD-KOR-"))
            for code in ecos:
                meta=tables[code]
                owner=meta["작성기관메타"]
                if owner=="공란":
                    flags.append("개별 표 작성자 확인")
                    labels.append("ECOS "+code+" "+meta["표명"]+" · 작성기관 확인 중")
                else:
                    labels.append(owner+" · 한국은행 ECOS "+code+" "+meta["표명"])
                    if owner!="한국은행":
                        flags.append("작성기관 병기·재제공 조건")
            side_types=parts(q[side+"근거"])
            row=items.pop((qid,side),None)
            if row:
                require(row["기업"]==q["기업"],"provider linkage")
            keys=sorted(parts(row["추가자료키"])) if row else []
            require(keys or side_types<={"unknown","bok","other","dart"},"unmatched third party "+qid)
            require(ecos or not side_types.intersection({"unknown","bok","other"}),"ECOS table missing")
            require(("oecd.cpi" in keys)==any(k.startswith("OECD-KOR-") for k in t),"CPI version mismatch")
            levels={registry[k]["확인수준"] for k in keys}
            if levels & {"미확인","제한"}:flags.append("보조자료 원조건 확인")
            if "dart" in side_types:flags.append("공시 실적 근거")
            if companies[c]["배수있는방법"]:flags.append("금융위 파생 배수 확인")
            if int(q["리서치색인연결"]):flags.append("리서치 문구와 출처 확인")
            out.append(dict(코드=c,기업=q["기업"],문항ID=qid,요인=q["변수"],방향=side,금액근거=q["금액근거"],
                보정출처=q[side+"근거"],ECOS표=" | ".join(ecos),ECOS표기초안=" / ".join(labels),
                보조자료키=" | ".join(keys),보조자료확인수준=" | ".join(sorted(levels)),
                조치=" · ".join(dict.fromkeys(flags+["공시·가공 출처 표시"])),상태="내부 전용"))
    require(not items and len(out)==1676,"incomplete directional review")
    save(target,out)
    print(len(out),'directions,',sum(bool(row["ECOS표"]) for row in out),'ECOS,',sum(bool(row["보조자료키"]) for row in out),'supplemented')
    print(Counter(x['보조자료확인수준'] for x in out))

if __name__=="__main__":
    reconcile(*map(Path,sys.argv[1:]))
