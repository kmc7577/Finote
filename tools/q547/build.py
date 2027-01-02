"""Q5.47. Local review only. No app updates, activation, old-rate fallback or downloads."""
import csv
import hashlib
import json
import math
import statistics
import sys
from pathlib import Path

from dart_check import SOURCES

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
DART = "https://dart.fss.or.kr/dsaf001/main.do?rcpNo="
TERMS = "https://opendart.fss.or.kr/intro/terms.do"
JRC = "https://joint-research-centre.ec.europa.eu/photovoltaic-geographical-information-system-pvgis/"
EEA = "https://www.eea.europa.eu/en/datahub/datahubitem-view/98f04097-26de-4fca-86c4-63834818c0c0"

def require(condition, message):
    if not condition:
        raise ValueError(message)

def read(p):
    return json.loads(p.read_bytes())

def rows(p):
    with p.open(encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))

def digest(x):
    return hashlib.sha256(json.dumps(x, ensure_ascii=False, sort_keys=True).encode()).hexdigest()

def annual(panel):
    require(all(isinstance(y,int) and 2010 <= y <= 2025 and math.isfinite(v) and v > 0 for y,v in panel.items()), "연도·양수 확인")
    return {y*12:panel[y]/panel[y-2]-1 for y in sorted(panel) if y-2 in panel}

def quarter(panel):
    require(len(panel)%4==0 and all(math.isfinite(v) and v>0 for v in panel), "분기 누적")
    single = [v-(panel[i-1] if i%4 else 0) for i,v in enumerate(panel)]
    require(min(single)>0, "분기 단독값")
    rolling = [sum(single[i:i+4]) for i in range(len(single)-3)]
    return {2022*12+3*i:rolling[i]/rolling[i-5]-1 for i in range(5,len(rolling))}

def nonoverlap(months, h):
    selected=[]
    for month in sorted(months,reverse=True):
        if not selected or selected[-1]-month >= h+12:
            selected.append(month)
    return selected[::-1]

def pair(moves, sign):
    signed={m:abs(r) for m,r in moves.items() if sign*r>0}
    if len(signed)<3 or max(signed)<2021*12:
        return None
    a,_,b=statistics.quantiles(signed.values(), method="inclusive")
    if not 0 < round(a*100,2) < round(b*100,2) or b>=1:
        return None
    excess=b-a-max(0.0604693285537647, 2*a)
    small,large=(a+min(a,excess/8), b-excess/2) if excess>1e-12 else (a,b)
    return [sign*100*v for v in (small,large,a,b)]

def sources(out):
    data={}
    def put(key,panel,source,links,unit,reason,limit,rights,level="대리",quarterly=False):
        data[key] = dict(series=key,source=source,links=links,unit=unit,reason=reason,limit=limit,
                         rights=rights,strength=level,sourceDigest=digest(panel),
                         moves=quarter(panel) if quarterly else annual(panel))
    def filing(key,kind,panel,label,unit,reason,limit):
        refs = SOURCES[kind][0]
        if kind=="lg": refs = refs[1:]
        put(key,panel,label+" · DART "+" / ".join(refs),[DART+r for r in refs]+[TERMS],unit,
            reason,limit,"공시 원문 미포함. 회사·접수번호·정정·가공 명시, 공개 전 인용 범위 검토.",
            "직접" if kind=="elec" else "대리", kind=="samsung")
    def hold(key,source,urls,why,task):
        data[key]=dict(series=key,source=source,links=urls,unit=None,reason=why,limit=task,rights="추가 근거 확보 전 사용 보류",
                       strength="부족",sourceDigest=None,moves={})
    # Reconcile independent ECOS result pages against the Q4.9 panel. Only BOK-authored 403Y002.
    for key,folder,item,label,why,limit in [
        ("car","premium","312111AA","승용차","한 사람이 사는 차 수가 같다면 승용차 수출 물량 변화로 승용차·SUV 구매 수요를 가늠할 수 있어요.","국내 판매, 현대차 점유율과 현지 생산은 따로 잡히지 않아요. 최근 하락 관측 부족 시 보류해요."),
        ("truck","premium","312113AA","트럭","한국에서 수출하는 트럭 물량을 밴과 트럭을 합친 상용차 수요의 단서로 썼어요.","내수·밴·버스 및 차급 구성은 달라요. 최근 하락 사례가 드물어요."),
        ("parts","premium","31213AA","자동차부품","완성차 한 대에 쓰는 부품 수와 납품 몫이 같다고 보고 수출 부품 물량을 참고했어요.","국내 신차용 납품과 해외 공장 생산은 빠지고 수리 부품도 섞일 수 있어요."),
        ("component","power","312132AA","자동차부분품","차량 부품 수요를 가늠하려 같은 품목군의 수출 물량을 봤어요.","특정 밸브·전자부품만의 지수는 아니에요. 내수, 전동화와 고객별 채택률이 달라요."),
        ("engine","power","312131AA","자동차용엔진","엔진 한 대당 필요한 부품 수를 유지하고 엔진 수출 물량을 참고했어요.","변속기, 국내 납품, 고객 구성, 전기차 전환 효과는 다를 수 있어요.")]:
        root=out/"q49/B"/folder
        raw=read(root/"kseries.json")["AV"+item]
        query="/403Y002/A/1999/2025/"+item
        require(raw["query"]==query and raw["kind"]=="A","표 경로")
        pages=read(root/"ecos.json")["StatisticSearch"+query]
        table=[r for p in pages.values() for r in p["rows"]]
        require(len(table)==pages["1"]["total"]==len(raw["values"])==len(set(r["TIME"] for r in table)),"표 중복·누락")
        require(all(r["STAT_CODE"]=="403Y002" and r["ITEM_CODE1"]==item and r["ITEM_NAME1"]==label and
                    r["UNIT_NAME"]=="2020=100" and float(r["DATA_VALUE"])==raw["values"][str(12*int(r["TIME"])+12)]
                    for r in table),"원표 대조")
        panel={int(r["TIME"]):float(r["DATA_VALUE"]) for r in table if 2010<=int(r["TIME"])<=2025}
        require(set(panel)==set(range(2010,2026)),"연속 관측")
        put(key,panel,"한국은행 ECOS 403Y002 "+item+" "+label+" 수출물량지수",
            ["https://ecos.bok.or.kr/api/StatisticSearch/sample/json/kr/"+str(i)+"/"+str(i+9)+query for i in (1,11,21)],
            "2020=100",why,limit,"한국은행 작성. 원표 없이 출처·항목·기간 및 나루 가공 사실 명시.")
    wdi=read(out/"q49/B/extra.json")["IS.SHP.GOOD.TU"]
    require("country/KOR/indicator/IS.SHP.GOOD.TU?" in wdi["url"] and wdi["kind"]=="annual","KOR TEU")
    panel={int(i)//12-1:v for i,v in wdi["values"].items() if int(i)%12==0}
    require(set(panel)==set(range(2010,2025)),"WDI 판본")
    put("port",panel,"UNCTAD · World Bank WDI IS.SHP.GOOD.TU 한국 항만 컨테이너 처리량",
        [wdi["url"],"https://data.worldbank.org/indicator/IS.SHP.GOOD.TU?locations=KR",
         "https://www.worldbank.org/ext/en/legal/terms-conditions/datasets","https://creativecommons.org/licenses/by/4.0/"],
        "TEU","국내 항만에서 처리한 컨테이너 수로 회사 하역 수요를 가늠했어요.",
        "회사별 항만과 점유율이 다르고 컨테이너 크기를 환산해요. 일반 화물은 포함하지 않아요.",
        "CC BY 4.0. 원기관·WDI·코드·변환·약관·라이선스 전달. 국가별 예외 재점검.")
    # Direct filing checks on 2026-12-28 KST. Values stay private with the reviewer.
    for key,values,usage in [
        ("home",[106.87,104.95,107.89,109.16,121.32,149.75,156.91,158.97],"주택용"),
        ("factory",[106.46,106.56,107.35,105.48,118.66,153.71,168.17,181.90],"산업용")]:
        filing(key,"elec",dict(enumerate(values,2018)),"한국전력공사 Ⅱ 주요 제품 가격변동추이 "+usage+" 평균 판매단가","원/kWh",
                "전기 사용량이 같다고 보고 "+usage+" 판매단가의 2년 변화를 참고했어요.",
                "가구·공장별 요금제와 계절별 사용 비중에 따라 같은 양의 청구액 변화와 달라요.")
    filing("chicken","dong",dict(enumerate([82460,87657,89945,85618,82084,78975,77575,76598],2018)),
           "동우팜투테이블 Ⅱ 생산실적 도계육","천 수","손질한 닭 마릿수를 판매량의 단서로 썼어요.",
           "평균 무게와 재고가 달라지면 판매 중량과 차이가 나요. 계열사와 시장점유율 표는 제외했어요.")
    for key,levels,service in [
        ("internet",[4758,4936,5161,5353,5578],"초고속인터넷"),
        ("tv",[5348,5353,5445,5576,5739],"IPTV")]:
        panel=dict(enumerate(levels,2021))
        filing(key,"lg",panel,"LG유플러스 Ⅱ.7 스마트홈(2022년 Ⅳ 경영진단) "+service+" 누적가입자","천 명",
               "연말 가입자 변화가 이용 가구 수를 대표한다고 봤어요.",
               "천 명 단위여서 오차가 있어요. 연말 가입자와 연평균 가구 수가 달라요. LG헬로비전은 제외했어요.")
    hold("med","심평원 의약품 유통 통계 · 국내 소매판매 대조",
         ["https://www.hira.or.kr/bbsDummy.do?brdBltNo=2403&brdScnBltNo=4&pgmid=HIRAA020045010000%2F","https://kosis.kr/nsistN/kosisUseGuide.do"],
         "유통 통계에 상업·변경 금지 표시가 있고 국내 전체 의약품 판매로 해당 처방 수를 구분할 수 없어요.",
         "질환별 처방 건수나 같은 성분·제형의 복용량을 독립 취득하고 약별 점유율과 출시 시기를 확인해야 해요.")
    hold("handling","케이씨티시 Ⅱ.2 하역 수입 · 해양수산부 전국 무역항 물동량",
         [DART+"20260319001225"]+["https://www.mof.go.kr/doc/ko/selectDoc.do?bbsSeq=10&docSeq="+n+"&menuSeq=971"
         for n in ("18716","30210","44714","55225","64735")]+["https://www.mof.go.kr/page/ko/selectPage.do?menuSeq=303&pageSeq=409"],
         "하역에 일반화물과 창고보관이 섞여 있어요. 컨테이너 처리량만으로는 범위가 다르고 해수부 발표별 자유이용 표시는 확인하지 못했어요.",
         "하역 계약의 화종 비중과 취급 항만별 화물 톤수, 공개 가능한 원표가 필요해요.")
    hold("solar","EU 공동연구센터 PVGIS 5.3 ERA5 수평면 일사량",
         [JRC+"general-information/usage-conditions-data-protection_en",JRC+"using-pvgis-5/api-non-interactive-service_en"],
         "대체 통계의 상업적 출처 표시 조건을 확인했지만 조회 시 서비스 중단 안내로 연결됐어요.",
         "발전소별 일사량을 12개월씩 합산하고 설치 용량과 증설·정비 기간을 대조해야 해요.")
    for kind,detail in [("credits","감축사업 배출권"),("eua","유럽 배출권 매매")]:
        for metric,unit in [("volume","같은 종류의 판매 톤수"),("price","같은 종류의 실제 판매액과 판매 톤수로 나눈 단가")]:
            hold(kind+metric,"에코아이 Ⅱ.2·4 "+detail+" 공시 검토"+(" · EU 환경청 등록부" if kind=="eua" else ""),
                 [DART+"20260317000743"]+([EEA] if kind=="eua" else []),
                 "2023~2025년 공시만으로는 같은 범위의 2년 변화가 세 건 미만이에요."+(" 유럽 경매와 회사의 재판매는 달라요." if kind=="eua" else ""),
                 detail+"에서 "+unit+"를 계약별로 구분하고 거래 시점과 통화를 맞춰야 해요.")
    filing("phone","samsung",[63295,119984,179510,229180,54361,95354,145798,189991,
                              52909,98686,147714,193500,53174,105085,161012,214259],
           "삼성전자 Ⅱ.3 HHP·스마트폰 등 생산실적 2022~2025년 16분기","천 대",
           "공시의 누적 생산 대수를 분기별로 나눠 네 분기씩 더하고 15개월 전과 비교했어요.",
           "재고·외주생산(ODM)·반품·유통 시차가 안정적일 때만 판매량의 단서가 돼요. 일반 휴대폰 혼합과 명칭 변경, 생산 범위 차이가 있어요. 출하·판매와 큰 괴리가 확인되면 사용을 멈춰요.")
    hold("asp","삼성전자 Ⅱ.2 주요 제품 가격변동추이",[DART+r for r in SOURCES["phoneprice"][0]],
         "2023년부터 스마트폰 가격으로 공시 범위를 바꿨어요. 반올림한 연간 변화로 15개월 차이의 평균가격을 구할 수 없어요.",
         "같은 제품군의 분기별 순판매액과 판매 대수가 필요해요. 생산 대수로 판매액을 나누지 않아요.")
    return data

MAPPING = {
    "003100-A28-01-total":"port", "005380-Q01":"car", "005380-Q03":"truck",
    "005930-Q52-01":"phone", "005930-Q52-02":"asp", "009070-handling-volume":"handling",
    "011210-B28-1-total":"parts", "012330-Q01":"parts", "012860-B28-1-total":"component",
    "q21-011320-drive-volume":"component","q21-011320-cabin-volume":"component",
    "013720-B28-1-total":"engine", "015760-B28-2":"home", "015760-B28-4":"factory",
    "032640-broadband-members":"internet", "032640-iptv-members":"tv", "088910-N01-total":"chicken",
    "185750-Q01":"med", "185750-Q03":"med", "185750-Q05":"med", "200780-Q05":"med",
    "q21-448280-credits-volume":"creditsvolume", "q21-448280-credits-price":"creditsprice",
    "q21-448280-eua-transactions":"euavolume", "q21-448280-eua-price":"euaprice",
    "475430-electric-volume":"solar"
}

def render(out):
    inputs=rows(out/"q547-inquiries/next-26.csv")
    ledger=rows(out/"q546/decisions.csv")
    keys={(r["문항ID"],r["방향"]):r for r in ledger}
    require(len(keys)==len(ledger)==1676 and len(inputs)==26 and
            {r["문항 ID"] for r in inputs}==set(MAPPING),"대상 불일치")
    catalog=read(ROOT/"landing/lib/active-catalog.json")
    src=sources(out)
    results=[]
    for x in inputs:
        code=x["코드"]
        qid=x["문항 ID"]
        entry=catalog[code]["digest"]
        s=read(ROOT/f"landing/public/engine/studies/{code}-{entry}.json")
        require(s["inputDigest"]==entry and s["code"]==code and s["name"]==x["기업"],"기존 원장 대조")
        q,=[q for q in s["questions"] if q["id"]==qid]
        c=q["calibration"]
        h=15 if code=="005930" else 24
        require(c["horizon"]==h and c["parts"]==1 and q["base_won"]>0,"기간·범위")
        for side in x["해당 방향"].split("·"):
            old=keys[qid,side]
            require(old["코드"]==code and old["요인"]==x["요인"] and old["보조자료키"],"방향 대조")
            sign={"상승":1,"하락":-1}[side]
            meta=src[MAPPING[qid]].copy()
            moves=meta.pop("moves")
            if qid=="185750-Q03" or code=="200780":
                meta["links"]=meta["links"]+["https://www.data.go.kr/data/15160328/fileData.do"]
                meta["limit"]+=" 건강보험공단 15160328은 제한 없는 본태성 고혈압(I10) 환자 수지만 원표 취득 시 HTTP 503이었고 고지혈증은 포함하지 않아요."
            answer=pair(moves,sign)
            years=[m for m,v in moves.items() if v*sign>0]
            if not answer and moves:
                meta.update(reason="최근 2021~2025년 종료 구간에 해당 방향이 없거나 같은 방향 자료 세 건을 확보하지 못했어요.",
                            limit=meta["limit"]+" 현대차의 실제 승용·RV 국내 및 수출 판매 대수를 별도로 대조해야 해요.")
            if not answer:
                meta["strength"]="부족"
            q1,q3,raw1,raw3=answer or [None]*4
            near,far=(3,4) if sign>0 else (1,0)
            def delta(p):
                return q["base_won"]*p/100/1e8 if p is not None else None
            # Keep current widths in a separate private comparison, never as a candidate or fallback.
            comparison=[c["rates"][i]*100 for i in (near,far)] if answer else [None,None]
            without=pair({m:v for m,v in moves.items() if m!=max(moves)},sign) if answer else None
            results.append(dict(code=code,id=qid,direction="up" if sign>0 else "down",status="candidate" if answer else "hold",
                smallPct=q1,largePct=q3,rawSmallPct=raw1,rawLargePct=raw3,horizonMonths=h,
                base=s["period"],target=s["target_period"],name=s["name"],question=q["question"],scope=q["scope"],
                driver=x["요인"],previousKeys=old["보조자료키"],inputDigest=entry,
                smallDeltaEok=delta(q1),largeDeltaEok=delta(q3),baseEok=q["base_won"]/1e8,
                observed=len(moves),directionCount=len(years),nonoverlapCount=len(nonoverlap(years,h)),
                endMonths=[f"{(m-1)//12:04d}-{(m-1)%12+1:02d}" for m in years],
                withoutLastPct=without[:2] if without else None,privateComparisonPct=comparison,
                **meta))
    require(len(results)==len(set((r["id"],r["direction"]) for r in results))==38 and
            len(set(r["code"] for r in results))==16, "고유 건수")
    return results

def save(out):
    data=render(out)
    target=out/"q552/evidence"
    target.mkdir(parents=True, exist_ok=True)
    fields=["code","name","id","direction","status","driver","strength","smallPct","largePct",
            "smallDeltaEok","largeDeltaEok","directionCount","nonoverlapCount","source","reason","limit","rights"]
    with (target/"decisions.csv").open("w",encoding="utf-8-sig",newline="") as f:
        w=csv.DictWriter(f,fieldnames=fields)
        w.writeheader()
        for r in data:
            w.writerow({k:r[k] for k in fields})
    with (target/"comparison.csv").open("w",encoding="utf-8-sig",newline="") as f:
        w=csv.writer(f)
        w.writerow(["code","id","direction","currentSmallPct","currentLargePct","smallPct","largePct","changeSmallPP","changeLargePP"])
        for r in data:
            a,b=r.pop("privateComparisonPct")
            if r["status"]=="candidate":
                w.writerow([r["code"],r["id"],r["direction"],a,b,r["smallPct"],r["largePct"],r["smallPct"]-a,r["largePct"]-b])
    (target/"candidates.json").write_text(json.dumps(data,ensure_ascii=False,allow_nan=False,indent=1)+"\n",encoding="utf-8")
    (target/"review.md").write_bytes((HERE/"README.md").read_bytes())
    print("candidate",sum(r["status"]=="candidate" for r in data),"hold",sum(r["status"]=="hold" for r in data))
    return data

if __name__=="__main__":
    save(Path(sys.argv[1]))
