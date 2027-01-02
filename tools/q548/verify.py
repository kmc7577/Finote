"""Check artifact parity, all direction records and the rendered offline reader."""
import argparse
import csv
import gzip
import json
import re
from hashlib import sha256
from pathlib import Path

import cards
from ecos import require


def verify(data, inputs):
    active = json.loads((cards.LANDING / "lib/active-catalog.json").read_bytes())
    require(data["releaseApproved"] is False and data["internal"] is True, "분리")
    with (inputs / "q546/ready/Q545-838.csv").open(encoding="utf-8-sig") as f:
        ledger = {r["문항ID"]: r for r in csv.DictReader(f)}
    require(len(ledger) == 838 and len(data["companies"]) == len(active) == 200, "분모")
    all_keys = set()
    for company in data["companies"]:
        code = company["code"]
        digest = active.pop(code)["digest"]
        study = json.loads((cards.LANDING / f"public/engine/studies/{code}-{digest}.json").read_bytes())
        require(study["receipt"] == company["receipt"] and study["period"] == company["period"], code)
        for q, row in zip(study["questions"], company["questions"], strict=True):
            key = q["id"]
            entry = ledger.pop(key)
            require(entry["종목코드"] == code and row["id"] == key and row["question"] == q["question"], key)
            require(row["locator"] and row["scope"] == q["scope"] and row["basis"] == q["calc"], key)
            rates = q["calibration"]["rates"]
            for name, side, pair in (("상승","up",rates[3:5]), ("하락","down",rates[1::-1])):
                r = row[side]
                require(r["pct"] == [x * 100 for x in pair], (key, side))
                require(r["reason"] and r["limit"] and r["method"] and r["source"], key)
                expected = set(re.findall(r"\d{3}Y\d{3}", entry[name+"표"]))
                require(set(r["tables"]) == expected, key)
                if expected:
                    require(re.search("/[AQM]/", r["source"]) or r["queries"], key)
                require(all(t in data["tables"] for t in expected), key)
                require("반대 방향" not in r["source"] and "FRED" not in r["source"], key)
                all_keys.add((code, key, side))
    require(not active and not ledger and len(all_keys) == 1676, "질문 누락")
    print("전수 대조", len(all_keys), "방향")


def corruption_cases(data, inputs):
    first = next(q["up"] for c in data["companies"] for q in c["questions"] if q["up"]["tables"])
    for field, bad in (("tables", []), ("pct", [0, 0]), ("limit", "")):
        previous = first[field]
        first[field] = bad
        try:
            verify(data, inputs)
        except ValueError:
            continue
        else:
            raise ValueError("변조 미탐지 " + field)
        finally:
            first[field] = previous
    print("표 누락·수치 변경·한계 누락 거부")


def browser(html, has_candidates):
    from playwright.sync_api import sync_playwright
    errors = []
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path="/usr/bin/chromium", args=["--disable-dev-shm-usage"])
        ctx = b.new_context(locale="ko-KR", has_touch=True)
        def block(route):
            errors.append(route.request.url)
            route.abort()
        ctx.route("**/*", block)
        page = ctx.new_page()
        page.on("pageerror", lambda exc: errors.append(str(exc)))
        page.set_content(html)
        result = page.evaluate("""() => {
          let count=0, sides=0, links=0, alternatives=0;
          for (let opt of picker.options) {
            picker.value=opt.value; render();
            count+=main.querySelectorAll("article").length;
            sides+=main.querySelectorAll(".side").length;
            alternatives+=main.querySelectorAll(".alt").length;
            for (const a of main.querySelectorAll("a")){
              if(a.protocol!=="https:" || !a.rel.includes("noreferrer"))throw Error("link");
              links++;
            }
          }
          return [count,sides,links,alternatives];
        }""")
        require(result[:2] == [838,1676] and result[3] == (38 if has_candidates else 0), result)
        print("브라우저 렌더링 문항·방향·링크·교체검토", result)
        page.locator("#filter").select_option("unknown")
        require(page.locator("#picker option").count() == 1 and page.locator("article").count() == 2, "공란")
        page.locator("#filter").select_option("pending")
        require(page.locator("#picker option").count() == 16, "보조자료")
        page.locator("#filter").select_option("")
        page.locator("#search").fill("없는회사용테스트")
        require(page.locator("article").count() == 0, "검색 없음")
        cases = {"카카오뱅크":"작성기관 미확정", "000020-Q02":"국가데이터처",
                 "462860-Q01":"633Y002/Q", "005930-Q52-04":"Bank of Korea",
                 "033240-Q54-01":"901Y038", "035420":"재분류", "163280":"이산화탄소"}
        for width,height,zoom in [(320,680,200),(390,840,100),(844,390,100),(1280,900,100)]:
            page.set_viewport_size({"width":width,"height":height})
            page.evaluate("z => document.documentElement.style.fontSize = z+'%'", zoom)
            for name, match in cases.items():
                page.locator("#search").fill(name)
                page.evaluate("document.querySelectorAll('details').forEach(x=>x.open=true)")
                require(match in page.locator("main").inner_text(), name)
                require(page.evaluate("document.documentElement.scrollWidth<=innerWidth"), (width, zoom, name))
        require(not errors, errors)
        print("화면 28건, 가로 넘침·네트워크·스크립트 오류 없음")
        b.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("inputs", type=Path)
    parser.add_argument("--out", type=Path)
    parser.add_argument("--candidates", type=Path)
    parser.add_argument("--browser", action="store_true")
    args = parser.parse_args()
    data = cards.build(args.inputs, args.candidates)
    if args.out:
        for name, contents in cards.artifacts(data).items():
            if name != "questions.json.gz":
                require((args.out / name).read_bytes() == contents, name+" 변경")
        raw = gzip.decompress((args.out / "questions.json.gz").read_bytes())
        meta = json.loads((args.out / "meta.json").read_bytes())
        require(meta["sha256"] == sha256(raw).hexdigest() and meta["totals"] == data["totals"], "지문")
        require(json.loads(raw) == json.loads(json.dumps(data)), "입력 변경")
        html = (args.out / "index.html").read_text()
        embedded = html.split('id="credits">',1)[1].split("</script>",1)[0]
        require(json.loads(raw) == json.loads(embedded), "화면과 데이터")
    else:
        html = (cards.HERE / "index.html").read_text().replace("{{DATA}}", json.dumps(data).replace("<","\\u003c"))
    if args.browser:
        browser(html, bool(args.candidates))
    verify(data,args.inputs)
    corruption_cases(data,args.inputs)
