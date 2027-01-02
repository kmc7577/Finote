"""Keep historical source labels untouched and attach separately verified metadata."""
BOK_URL="https://www.bok.or.kr/portal/bbs/B0000501/view.do?menuNo=201264&nttId=10095267"
def verified(meta):
    item=meta["181Y002"]
    assert "1.6.1.2.1." in item["표 이름"] and "차주당 가계대출 잔액" in item["표 이름"]
    # Release 2025-12-22, summary, pp. 17 and 28. Aggregated series, never individual records.
    return {**meta,"181Y002":{**item,"작성기관":"한국은행","다음 확인":"NICE 표본 기반 집계의 가공 및 재배포 조건 대조","한국어":BOK_URL}}
