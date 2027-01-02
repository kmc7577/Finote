"""Reproduce the private candidate file and independently check all signed quartiles."""
import hashlib
import math
from pathlib import Path
import sys
from urllib.parse import urlparse

import build

def eq(a,b):
    if not math.isclose(a,b,abs_tol=1e-9,rel_tol=1e-12):
        raise ValueError((a,b))

def check(out):
    require=build.require
    target=out/"q552/evidence"
    actual=build.read(target/"candidates.json")
    comparison=build.rows(target/"comparison.csv")
    compare={(r["id"],r["direction"]):r for r in comparison}
    flat=build.rows(target/"decisions.csv")
    replay=build.render(out)
    data=build.sources(out)
    require(len(flat)==len(actual)==len(replay)==38 and len(compare)==len(comparison)==20,"행 수")
    pending=0
    for row,new,copy in zip(actual,replay,flat):
        old=new.pop("privateComparisonPct")
        require(row==new and all((str(row[k]) if row[k] is not None else "")==v for k,v in copy.items()),"재현·CSV 불일치")
        require(all(row[k] for k in ("reason","source","limit","rights","links","question","scope")),"설명 누락")
        require(all(urlparse(v).scheme=="https" and urlparse(v).hostname for v in row["links"]),"주소 형식")
        key=row["id"],row["direction"]
        if row["status"]=="hold":
            pending+=1
            require(key not in compare and all(row[k] is None for k in ("smallPct","largePct","rawSmallPct","rawLargePct","smallDeltaEok","largeDeltaEok")),"보류 침투")
            continue
        sign=1 if row["direction"]=="up" else -1
        comp=compare[key]
        obs=data[row["series"]]["moves"]
        magnitudes=sorted(abs(v)*100 for v in obs.values() if v*sign>0)
        selected=[]
        for t in sorted(obs):
            if obs[t]*sign>0 and (not selected or t-selected[-1]>=row["horizonMonths"]+12):
                selected.append(t)
        require(len(selected)==row["nonoverlapCount"] and len(magnitudes)==row["directionCount"]>=3,"부호별 구간")
        def interp(q):
            i,r=divmod(q*(len(magnitudes)-1),4)
            return (magnitudes[i]*(4-r)+magnitudes[i+1]*r)/4
        a,b=interp(1),interp(3)
        diff=max(0,b-a-max(6.04693285537647,2*a))
        for i,(degree,n) in enumerate([("Small",min(a*2,a+diff/8)),("Large",b-diff/2)]):
            eq(row["raw"+degree+"Pct"],sign*(a,b)[i])
            eq(row[degree.lower()+"Pct"],sign*n)
            eq(row[degree.lower()+"DeltaEok"],row["baseEok"]*((1+sign*n/100)-1))
            eq(float(comp["current"+degree+"Pct"]),old[i])
            eq(float(comp["change"+degree+"PP"]),sign*n-old[i])
        require(0<sign*row["smallPct"]<sign*row["largePct"]<100,"부호·순서")
    require(pending==18,"보류 수")
    # New inputs. Annual rolling windows, combinations, sparse data and unchanged values.
    require(build.pair({24240:.03,24252:.08},1) is None and build.pair({24240:.03,24252:.03,24264:.03},1) is None,"빈약한 사례")
    require(build.pair({24180:-.08,24192:-.05,24204:-.03},-1) is None,"최근 관측 없음")
    require(build.annual({2018:10,2019:9,2020:10})=={24240:0},"보합")
    for invalid in [0,-1,None,float("nan")]:
        try:
            build.annual({2020:invalid})
        except (ValueError,TypeError):
            pass
        else:
            raise ValueError("입력 경계")
    eq(build.quarter([10,30,60,100,20,50,80,110,15,35,60,100])[24279],.05)
    eq(data["phone"]["moves"][24279],(189991-54361+52909)/229180-1)
    eq(data["phone"]["moves"][24300],214259/(189991-145798+147714)-1)
    eq(data["internet"]["moves"][2024*12],5353/4936-1)
    eq(data["home"]["moves"][2025*12],158.97/149.75-1)
    eq(data["chicken"]["moves"][2025*12],76598/78975-1)
    eq(100*1.1*.95,104.5)
    print("38 rows verified · 40 widths · 40 revenue deltas · 18 holds ·",hashlib.sha256((target/"candidates.json").read_bytes()).hexdigest())

if __name__=="__main__":
    check(Path(sys.argv[1]))
