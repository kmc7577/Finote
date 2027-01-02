"""Audit the internal tree, producing only private decision logs. No financial values exported."""
from collections import Counter, defaultdict
import csv
from hashlib import sha256
import json
from pathlib import Path
import sys
from package import require,verify,pack

def read(p):
    return list(csv.DictReader(p.open(encoding='utf-8-sig')))
def parts(text):
    return set(text.split(" | "))-{"","-"}
def save(out,rows):
    with out.open("x",encoding="utf-8-sig",newline="") as f:
        writer=csv.DictWriter(f,fieldnames=rows[0])
        writer.writeheader()
        for r in rows:
            require(all(not str(v).startswith(("=","+","-","@")) for v in r.values()),"unsafe spreadsheet entry")
            writer.writerow(r)
def audit(ledger,tables,review,out):
    repo=Path(__file__).resolve().parents[2]
    eng=repo/"landing/public/engine"
    cat=json.loads((repo/"landing/lib/active-catalog.json").read_text())
    used=read(ledger)
    info={r["표코드"]:r for r in read(tables)}
    by_company=defaultdict(dict)
    for r in used:
        code=r["종목코드"]
        key=r["문항ID"]
        require(key not in by_company[code],"duplicate ID")
        by_company[code][key]=r
    require(len(cat)==200 and set(by_company)==set(cat) and len(used)==838,"version mismatch")
    before=verify(review,pack())
    require(not out.resolve().is_relative_to(review.resolve()),"private output in public folder")
    report=[]
    active=set()
    tags=defaultdict(set)
    for c,entry in sorted(cat.items()):
        f=eng/"studies"/(c+"-"+entry["digest"]+".json")
        s=json.loads(f.read_bytes())
        require(s["code"]==c and entry["digest"]==s["inputDigest"],"digest code")
        require(len(s["questions"])==entry["questions"]==len(by_company[c]),"question count")
        active.add(f)
        profile=s["peerProfile"]
        methods=profile["methods"]
        tables=set()
        money=set()
        sources=set()
        for q in s["questions"]:
            r=by_company[c].pop(q["id"])
            require(s["name"]==r["기업"] and "fred" not in str(q).lower(),"name or source")
            money.update(parts(r["금액근거"]))
            for side in ["상승","하락"]:
                tables.update(t for t in parts(r[side+"표"]) if not t.startswith("OECD-KOR-"))
                kinds=parts(r[side+"근거"])
                require(kinds,"missing source")
                sources.update(kinds)
                for k in kinds:tags[k].add((c,q["id"],side))
        require(not by_company[c] and tables<=set(info),"unresolved references "+c+" "+str(tables-set(info)))
        other={t for t in tables if info[t]["작성기관메타"] not in ("한국은행","공란")}
        unknown={t for t in tables if info[t]["작성기관메타"]=="공란"}
        todo=["공시·가공 표기", "공통 JS 분리"]
        if methods:todo.append("시세 기반 가공값 허용 범위")
        if unknown:todo.append("ECOS 표 작성기관 확정")
        if other:todo.append("타기관 조건")
        if s["research"]:todo.append("리서치 색인·표현")
        if sources-{"bok","dart","unknown","other"}:todo.append("외부 제공처별 조건")
        report.append(dict(코드=c,기업=s["name"],질문=entry["questions"],기본법=s["recommended"],
          기본에배수=int(s["recommended"] in methods),배수있는방법=" | ".join(sorted(methods)),비교사수=len(profile["peers"]) if methods else 0,
          금액=" | ".join(sorted(money)),근거=" | ".join(sorted(sources)),한은명시=" | ".join(sorted(tables-other-unknown)),
          한국은행추정=" | ".join(sorted(unknown)),타기관=" | ".join(sorted(other)),리서치색인=len(s["research"]),
          상태="내부 전용",공개전확인=" · ".join(todo),입력SHA256=sha256(f.read_bytes()).hexdigest()))
    tags_out=[dict(근거=k,기업=len({x[0] for x in v}),문항=len({x[:2] for x in v}),방향=len(v)) for k,v in sorted(tags.items())]
    require(not tags.get("fred") and len(set.union(*tags.values()))==1676,"sources mismatch")
    require(len(active)==200 and sum(bool(r["배수있는방법"]) for r in report)==199,"unexpected multiple set")
    allfiles=sorted(x for x in eng.rglob("*") if x.is_file())
    hold=[]
    for f in allfiles:
        require(not f.is_symlink(),"link in engine")
        rel=f.relative_to(eng)
        group=("현행 기업" if f in active else "과거 기업" if rel.parts[0] in ("studies","products")
               else "사업 설명" if rel.parts[0]=="insights" else "공통·기타")
        raw=f.read_bytes()
        hold.append(dict(내부경로=rel.as_posix(),종류=group,바이트=len(raw),해시=sha256(raw).hexdigest(),
          구출처단서=int(b'stockanalysis.com' in raw.lower()),외부제공="제외"))
    require(before==verify(review,pack()),"public files changed")
    require(not ({r["해시"] for r in hold}&{sha256(v).hexdigest() for v in pack().values()}),"public asset reused")
    out.mkdir(exist_ok=False)
    save(out/"companies.csv",report)
    save(out/"sources.csv",tags_out)
    save(out/"private-files.csv",hold)
    stats=dict(review=before,publicRealCompanies=0,publicEngineFiles=0,privateCompanies=len(active),
      internalFiles=len(hold),category=Counter(x["종류"] for x in hold),questionCount=len(used),directions=2*len(used),
      defaultPeer=sum(x["기본에배수"] for x in report),anyPeer=sum(bool(x["배수있는방법"]) for x in report),
      researchCompanies=sum(bool(x["리서치색인"]) for x in report),researchLinks=sum(x["리서치색인"] for x in report),
      legacyHints=sum(x["구출처단서"] for x in hold),use="offline review only")
    (out/"inventory.json").write_text(json.dumps(stats,ensure_ascii=False,indent=2))
    print(stats)
if __name__=="__main__":
    audit(*map(Path,sys.argv[1:]))
