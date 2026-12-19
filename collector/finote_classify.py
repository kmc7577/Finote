"""Finote 사업 분류 v1. Python 3.10+, 외부 패키지 없음.
저장소 루트에서 python finote_classify.py --root . --out results
별도 환경에서는 --snapshot inputs.jsonl 로 동일 입력 재실행.
선택: --products products.csv (종목코드,접수번호,항목 3열, 헤더 포함).
동일 공시에서 검토한 제품·서비스 항목만 한 행씩 추가. 전문 입력 금지.
자동 판정은 조사 후보일 뿐 사업 비중, 질문 적합성, 기업가치와 별개.
"""

import argparse
import collections
import csv
import json
import re
from pathlib import Path

GROUPS = {
    "제품 판매": "01 03 10 11 12 13 14 15 16 17 18 19 20 21 22 23 24 25 26 27 28 29 30 31 32 33",
    "공사·수주": "41 42",
    "유통·판매": "45 46 47",
    "운송·물류": "49 50 51 52",
    "콘텐츠·소프트웨어": "58 59 60",
    "통신·정보서비스": "61 62 63",
    "금융": "64 65 66",
    "부동산": "68",
    "연구·전문서비스": "70 71 72 73 74",
    "공급·처리": "35 38",
    "서비스": "55 75 76 85 90 91 95 96",
}
PREFIX = {p: m for m, keys in GROUPS.items() for p in keys.split()}
SPECIAL = {
    "64992": "지주 구조 검토",
    "64121": "은행",
    "301": "완성차",
    "303": "자동차 부품",
    "29271": "반도체 장비",
    "261": "반도체",
    "582": "소프트웨어",
    "631": "정보 중개·처리",
    "311": "선박",
    "701": "연구개발",
    "212": "의약품",
    "211": "의약 원료·바이오",
}
# 태그 | 매출 항목 검색식 | 사용자 판단 소재 (확정 질문이 아님)
RULES = """메모리|(?:DRAM|NANDFlash|^메모리$)|서버용 메모리 수요
스마트폰|스마트폰|교체 주기
TV·모니터|TV·모니터|기기 교체
가전|Home Appliance|가전 교체 시기
광고|광고|광고주 지출
검색 플랫폼|서치플랫폼|검색 이용 빈도
커머스|커머스|구매 빈도
콘텐츠|콘텐츠|유료 콘텐츠 소비
핀테크|핀테크|결제·금융 이용
자동차|^차량$|차량 교체
금융|^금융$|자금 수요
임대|임대|재계약
제약|의약|의약품 수요
반도체 장비|반도체.*장비|설비투자
반도체 소재|반도체.*(?:황산|가스)|공정 가동
반도체|반도체(?!.*(?:장비|황산|가스))|고객사 구매
클라우드|클라우드(?!외)|기업 도입
게임|게임|이용자 유지
화장품|화장품|브랜드 재구매
운송|운송|화물량·여객 수요 구분
물류|물류(?!시스템)|물동량
철강|철강|전방 산업 수요
조선|조선|신규 선박 발주
건설|건설|공사 발주
에너지 저장|^ESS$|저장장치 도입
연료전지|연료전지|발전설비 도입
전지 소재|전지.*(?:분리막|소재)|전지 생산량
전지 장비|전지.*(?:장비|기자재)|공장 투자
전지 관련|(?<!연료)전지(?!.*(?:소재|분리막|장비|기자재))|셀과 소재 구분
전선|전력선|전력망 투자
소프트웨어|소프트웨어|기업 도입·재계약
자동차 부품|자동차.*부품|고객사 생산량
광학|광학|기기 탑재 수요
석유화학|석유화학|소재 수요
가스 공급|도시가스|사용량
교육|교육|수강 수요
식품|식품|재구매
사료|사료|사육 수요
제지|제지|종이 수요
의류|의류|의류 구매
의료기기|의료기기|병원 장비 도입
디스플레이 장비|디스플레이.*장비|공장 투자
디스플레이|디스플레이(?!.*장비)|패널 수요
로열티|로열티|라이선스 갱신
통신|통신서비스|가입자 유지
방산|방산|정부 발주
위탁생산|CDMO|제약사 외주
태양광|태양광|설비 도입
호텔|호텔|객실 수요
렌탈|렌탈|계약 갱신
유통|유통|판매 채널 이용
바이오|바이오|제품과 연구용역 구분
정유|정유|연료 소비
부동산|부동산|거래와 임대 구분
의료서비스|의료서비스|진료 수요
선박|선박|건조와 운항 구분"""
rules = [
    [line.split("|")[0], line.split("|", 1)[1].rsplit("|", 1)[0], line.rsplit("|", 1)[1]]
    for line in RULES.splitlines()
]


def read_repo(root):
    def data(name):
        s = (root / "dist/data" / (name + ".js")).read_text(encoding="utf8")
        return json.JSONDecoder().raw_decode(s[s.index("={") + 1 :])[0]

    seg = data("audit-statements")["segments"]
    for code, name, market, k, e, eps, fs, rcpt, rows in data("dart-archive")["dart"]["companies"]:
        v = seg.get(code, {})
        if v.get("receipt", rcpt) != rcpt:
            v = {}
        yield [code, name, k, rcpt, v.get("kind", ""), [z[0] for z in v.get("rows", [])]]


def classify(row, extra=()):
    code, name, k, rcpt, kind, labels = row
    group = next((v for p, v in SPECIAL.items() if k.startswith(p)), PREFIX.get(k[:2], "기타 검토"))
    base = [] if kind == "reported-geography" else labels
    # Reporting duration varies even among December filings. Keep the receipt
    # selected by the reviewer; never substitute another year's product table.
    period = "사업보고서 · 결산 기간 확인"
    hits = {}
    for label in [*base, *extra]:
        if re.search("㈜|주식회사|종속기업|\\(주\\)|법인|Corp[.]|Ltd[.]", label, re.I):
            continue
        clean = re.sub(r"\s+", "", label)
        for tag, pattern, topic in rules:
            if re.search(pattern.replace(" ", ""), clean, re.I):
                hits.setdefault(tag, (label, topic))
    if "자동차 부품" in hits and "자동차" in hits and "차량" not in base:
        hits.pop("자동차")
    if hits:
        status = "복수 단서" if len(hits) > 1 else "단일 단서"
    elif kind == "reported-geography":
        status = "지역 자료"
    elif labels or extra:
        status = "항목 재검토"
    else:
        status = "세부 자료 없음"
    return [
        code,
        name,
        k,
        group,
        status,
        " · ".join(hits),
        " / ".join(dict.fromkeys(z[0] for z in hits.values())) or " / ".join(labels[:3]),
        " · ".join(z[1] for z in hits.values()),
        period,
        "https://dart.fss.or.kr/dsaf001/main.do?rcpNo=" + rcpt,
    ]


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    for key, default in [("root", "."), ("snapshot", None), ("out", "results"), ("products", None)]:
        ap.add_argument("--" + key, type=Path, default=default)
    a = ap.parse_args()
    rows = (
        list(map(json.loads, a.snapshot.read_text(encoding="utf8").splitlines()))
        if a.snapshot
        else list(read_repo(a.root))
    )
    keys = {r[0]: r[3] for r in rows}
    if (
        not rows
        or len(keys) != len(rows)
        or any(not re.fullmatch(r"\d{6}", k) or not re.fullmatch(r"\d{14}", v) for k, v in keys.items())
    ):
        raise ValueError("종목코드·접수번호·중복 확인")
    extras = collections.defaultdict(list)
    if a.products:
        with a.products.open(encoding="utf-8-sig") as f:
            it = csv.reader(f)
            if next(it) != ["종목코드", "접수번호", "항목"]:
                raise ValueError("제품 파일 열 확인")
            for code, no, item in it:
                if keys.get(code) != no or not item.strip():
                    raise ValueError(code + " 접수번호 또는 항목 확인")
                extras[code].append(item.strip())
    out = [classify(r, extras[r[0]]) for r in rows]
    a.out.mkdir(parents=True, exist_ok=True)

    def write(file, vals):
        with (a.out / file).open("w", encoding="utf-8-sig", newline="") as f:
            csv.writer(f).writerows(
                [
                    [
                        "'" + s
                        if isinstance(s, str) and s.lstrip().startswith(("=", "+", "-", "@"))
                        else s
                        for s in row
                    ]
                    for row in vals
                ]
            )

    write(
        "classification.csv",
        [
            [
                "종목코드",
                "기업명",
                "업종",
                "업종 기반 가설",
                "근거 상태",
                "사업 단서",
                "공시 항목 예시",
                "검토 소재",
                "자료 기간",
                "공시 링크",
            ],
            *out,
        ],
    )
    write("rules.csv", [["사업 단서", "검색식", "검토 소재"], *rules])
    (a.out / "rows.json").write_text(json.dumps(out, ensure_ascii=False), encoding="utf8")
    print(len(out), collections.Counter(x[4] for x in out))


if __name__ == "__main__":
    main()
