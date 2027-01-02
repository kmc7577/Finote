"""Manual verification of filings, only the selected table rows are printed. No authentication."""
import html
import hashlib
import re
import subprocess
import sys
import time
import urllib.parse

SOURCES = {
    "port": (["20260319001225"], r"사업의 개요|주요 제품|원재료 및 생산설비|매출 및 수주", r"컨테이너|하역"),
    "lg2022": (["20230302000615"], r"사업의 개요|주요 제품|매출 및 수주|이사의 경영진단", r"(?:IPTV|초고속 인터넷).{0,75}(?:누적|가입자|천명)"),
    "samsung": (['20220516001751', '20220816001711', '20221114001832', '20230307000542', '20230515002335', '20230814002534', '20231114002109', '20240312000736', '20240516001421', '20240814003284', '20241114002642', '20250311001085', '20250515001922', '20250814003156', '20251114002447', '20260310002820'], r"원재료 및 생산설비", r"(?:스마트폰 등|HHP) 생산실적은"),
    "phoneprice": (['20230307000542', '20240312000736', '20250311001085', '20260310002820'], r"주요 제품", r"스마트폰|HHP"),
    "dong": (["20210318000788", "20230323000429", "20260319000608"], r"사업의 내용|원재료 및 생산설비", r"도계육\s+[0-9]"),
    "lg": (["20210304000627", "20220303000725", "20230302000615", "20240313001130", "20250317000701", "20260313000442"], r"사업의 내용|기타 참고사항", r"IPTV.{0,45}(?:누적|가입자|천명)"),
    "hy": (["20220217000967", "20220217001036", "20240314001531", "20260318001394"], r"사업의 내용|매출 및 수주상황|원재료 및 생산설비", r"승용|소형상용|대형상용|RV|국내공장|판매대수"),
    "elec": (["20210514000023", "20230525000309", "20260317000686"], r"사업의 내용|주요 제품", r"(?:주\s*택\s*용|산\s*업\s*용).*?\d+\.\d+"),
}

def fetch(url):
    time.sleep(1.1)
    raw = subprocess.check_output(["curl", "--max-time", "20", "-fsS", url])
    return raw.decode(), hashlib.sha256(raw).hexdigest()

def check(ref, section, terms):
    root = "https://dart.fss.or.kr"
    page, _ = fetch(root + "/dsaf001/main.do?rcpNo=" + ref)
    for block in re.split(r"\bvar node\d+\s*=\s*\{\};", page)[1:]:
        items = dict(re.findall(r"""node\d+\['(\w+)'\]\s*=\s*"([^"]+)"\s*;""", block))
        title = items.get("text", "")
        if items.get("rcpNo") != ref or not re.search(section, title):
            continue
        if "사업의 내용" in title and int(ref[:4]) > 2021 and ref not in ["20220217000967","20220217001036"]:
            continue
        query = urllib.parse.urlencode({k:items[k] for k in ["rcpNo","dcmNo","eleId","offset","length","dtd"]})
        url = root + "/report/viewer.do?" + query
        print(ref,title,url,flush=True)
        body, digest = fetch(url)
        print(digest)
        for row in re.findall(r"<(?:tr|p)\b.*?</(?:tr|p)>", body, re.I | re.S):
            text = " ".join(html.unescape(re.sub(r"<[^>]*>", " ", row)).split())
            match = re.search(terms, text)
            if match:
                print(text[max(0,match.start()-18):match.end()+105],flush=True)

if __name__ == "__main__":
    for key in sys.argv[1:]:
        receipts, section, terms = SOURCES[key]
        for ref in receipts:
            try:
                check(ref, section, terms)
            except subprocess.CalledProcessError as error:
                print(ref, error.returncode, flush=True)
