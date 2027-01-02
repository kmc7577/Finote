"""Offline bilingual assertions and optional online verification of ECOS public metadata."""
import hashlib
import json
import re
import time
from urllib.request import urlopen

DATE = "2026-12-28"
POLICY = "https://ecos.bok.or.kr/mobile/index.html"
API = "https://ecos.bok.or.kr/api/StatisticTableList/sample/json/{}/1/10/{}"
# Korean ORG_NAME null for all six. These are observed English values, not inferred owners.
CHECKS = {
    "151Y001": ("0000000036", "Q", "Bank of Korea"),
    "181Y002": ("0000001004", "Q", None),
    "402Y016": ("0000000215", "M", "Bank of Korea"),
    "404Y014": ("0000000204", "M", "Bank of Korea"),
    "501Y086": ("0000000248", "A", None),
    "722Y001": ("0000000048", "D", "Bank of Korea"),
}
SUPPORT = {
    "181Y002": "https://www.bok.or.kr/portal/bbs/B0000501/view.do?menuNo=201264&nttId=10095267",
    "501Y086": "https://www.bok.or.kr/portal/bbs/B0000233/view.do?menuNo=200707&nttId=10083163",
}


def require(test, message):
    if not test:
        raise ValueError(message)


def table_map(rows):
    require(len(rows) == 31 and {r["표코드"] for r in rows if r["작성기관메타"] == "공란"} == CHECKS.keys(), "표 목록")
    tables = {}
    for row in rows:
        code = row["표코드"]
        kr = row["작성기관메타"]
        require(row["메타URL"] == API.format("kr", code) and code not in tables, code)
        table = dict(title=row["표명"], kr=row["메타URL"], owner=kr, krOwner=kr, common=int(row["공통JS"]),
                     directions=int(row["방향"]), checked=DATE, evidence="국문 표")
        if code in CHECKS:
            parent, cycle, en = CHECKS[code]
            table.update(parent=parent, cycle=cycle, en=API.format("en", code), enOwner=en,
                         owner="한국은행" if en else "작성기관 미확정", evidence="영문 표" if en else "한·영 공란",
                         family=row["통계군URL"], support=SUPPORT.get(code, ""))
        tables[code] = table
    return tables


def get(url):
    time.sleep(.35)
    with urlopen(url, timeout=20) as response:
        return response.read()


def verify_online():
    for code, (parent, cycle, en) in CHECKS.items():
        for lang, expected in (("kr", None), ("en", en)):
            blob = get(API.format(lang, code))
            row, = json.loads(blob)["StatisticTableList"]["row"]
            require((row["P_STAT_CODE"], row["STAT_CODE"], row["CYCLE"], row["ORG_NAME"]) ==
                    (parent, code, cycle, expected), (code, lang, "작성자·표 변경"))
            print(code, lang, expected, hashlib.sha256(blob).hexdigest(), flush=True)
    path, = re.findall(r'src="(/mobile/static/js/main\.[a-f0-9]+\.chunk\.js)"', get(POLICY).decode())
    policy = get("https://ecos.bok.or.kr" + path)
    text = re.sub(r'\\u([0-9a-fA-F]{4})', lambda m: chr(int(m[1], 16)), policy.decode())
    require(all(t in text for t in ("통계정보이용지침", "가공 및 재배포", "해당 통계작성기관(저작자)의 승인",
                                   "임의로 변경하거나 왜곡")), "지침 변경")
    print(path, hashlib.sha256(policy).hexdigest())


if __name__ == "__main__":
    verify_online()
