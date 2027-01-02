"""Internal sensitivity audit. Never drop an issuer from the live comparison."""
import json, math, csv, sqlite3, sys
from statistics import median
from pathlib import Path
from collections import Counter

def load(p): return json.loads(p.read_bytes())
def audit(root, engine, out, october=None):
    cat=load(Path("landing/lib/active-catalog.json"))
    docs={k:load(engine/"studies"/(k+"-"+v["digest"]+".json")) for k,v in cat.items()}
    assert len(docs)==200
    snapshot=root/"naru-q327/collector/final/full-batch.sqlite"
    with sqlite3.connect(snapshot.resolve().as_uri()+"?mode=ro&immutable=1",uri=True) as db:
        state=json.loads(db.execute("select content from current_state where id=1").fetchone()[0])
    clock=state["calendar"]
    assert len(set(clock))==len(clock)==60
    rows,alts,dates=[],[],[]
    for c,d in docs.items():
        p=d["peerProfile"]
        for key,m in p["methods"].items():
            assert m["common"]==len(m["dates"])==len(set(m["dates"])) and m["dates"]==sorted(m["dates"])
            if 0<m["common"]<6:
                dates.append([c,d["name"],key,key==d["recommended"],m["common"]," ".join(m["dates"])])
        k=d["recommended"]
        if k not in p["methods"] or p["methods"][k]["common"]>=6:continue
        m=p["methods"][k]
        keys=p["peers"]
        pool=[t for t in clock if c!="471820" or t>="20260630"]
        series={i:state["series"][i][k] for i in [c,*keys]}
        if c=='002390' and october:
            supplement=load(october)
            assert supplement['peers']==keys and supplement['dates']==m['dates']==['20261030','20261130']
            pos=keys.index('001060')+1
            assert '20261030' not in series['001060']
            series['001060']=dict(series['001060'],**{'20261030':supplement['october'][pos]})
        def overlap(peers):
            return [t for t in pool if all(t in series[i] for i in [c,*peers])]
        def multiple(ts,peers,choice=None):
            assert ts and peers
            values=[median(series[i][t] for t in ts) for i in [c,*peers]]
            assert all(math.isfinite(v) and v>0 for v in values)
            weights=[2 if choice==i else 1 for i in peers]
            blend=.4*values[0]+.6*sum(x*w for x,w in zip(values[1:],weights))/sum(weights)
            if ts==m["dates"] and peers==keys:
                assert values==[m["own"],*m["values"]]
                right=sum(m["values"])+(m["values"][keys.index(choice)] if choice else 0)
                assert math.isclose(blend,m["own"]*.4+right*.6/(len(keys)+bool(choice)),rel_tol=1e-12)
            return blend
        ts=overlap(keys)
        assert ts==m["dates"] and len(ts)>=1
        base=multiple(ts,keys)
        pct=lambda x:round(100*(x/base-1),3)
        month=[pct(multiple([t for t in ts if t!=drop],keys)) for drop in ts if len(ts)>1]
        shifts=[pct(multiple(ts,keys,i)) for i in keys]
        for i,name in zip(keys,p["names"]):
            others=[a for a in keys if a!=i]
            nt=overlap(others)
            same=multiple(ts,others)
            extended=multiple(nt,others)
            alts.append([c,d["name"],name,len(ts),len(nt),pct(same),round(100*(extended-same)/base,3),pct(extended),
                         "최소 두 곳 미달" if len(others)<2 else "구성 민감도 검사용"])
        rows.append([c,d["name"],k," · ".join(p["names"]),len(ts)," ".join(ts),
                     min(month) if month else "측정 불가",max(month) if month else "측정 불가",min(shifts),max(shifts),m["warning"]])
    assert len(rows)==8
    for name,header,data in [
        ("peer",["코드","회사","방식","현행 비교기업","공통 월말 수","적용일","한 달 제외 최소 변화%","한 달 제외 최대 변화%","한 곳 선택 최소 변화%","한 곳 선택 최대 변화%","기존 주의사항"],rows),
        ("alternatives",["코드","회사","분석상 제외해 본 곳","기존 월수","제외 후 월수","기존 월 고정 시 변화%","기간 차이 추가효과%p","총변화%","판정"],alts),
        ("methods-short",["코드","회사","방식","기본 여부","월수","적용일"],dates)]:
        with (out/(name+".csv")).open("w",encoding="utf-8-sig",newline="") as f:
            csv.writer(f).writerows([header,*sorted(data)])
    print(len(rows),len(alts),len(dates),len(set(i[0] for i in dates)))

if __name__=="__main__":
    if not __debug__:raise SystemExit("Enable assertions")
    audit(*map(Path,sys.argv[1:]))
