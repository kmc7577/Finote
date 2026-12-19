#!/usr/bin/env python3
"""수집 결과(companies/*.json)를 Finote 다차원 기업분류 후보로 바꾼다.

원칙
- 공시 숫자는 그대로 쓰고(공시 확인), 비중·결합은 계산 근거를 남긴다(공시 기반 계산).
- 규칙이 정한 값은 '규칙 기반 추론'이며 모두 '수동 검토 필요'로 둔다.
- 근거가 없으면 '미확인'으로 남긴다. 빈칸을 추정값으로 채우지 않는다.
- review.csv에서 '제외'로 표시한 후보는 쓰지 않는다. '승인'만 쓰려면 --approved-only.

  python finote_classify.py --in out --out out          # out/classification.json, classification.csv
  python finote_classify.py --in pilot --review pilot/review.csv --approved-only
"""
from __future__ import annotations

import argparse
import csv
import json
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
CLASSIFIER_VERSION = "classify-1.3.0"

DIMENSIONS = ["industry", "customer_type", "revenue_model", "demand", "competition", "cost_asset", "external", "stage"]
DIM_KO = {"industry": "산업·사업 영역", "customer_type": "고객 유형", "revenue_model": "수익 창출 방식", "demand": "수요 발생 구조",
          "competition": "경쟁 구조", "cost_asset": "비용·자산 구조", "external": "외부 환경 노출", "stage": "성장 단계",
          "sales_channel": "판매 경로(참고)"}

KIND_RANK = {"product": 30, "segment": 25, "fin_income": 25, "segment_matrix": 20, "customer": 10, "sales_type": 5, "region": 0}


def load_rules(path: Path) -> dict:
    d = json.loads(path.read_text(encoding="utf-8"))
    for r in d["rules"]:
        r["re"] = re.compile(r["pattern"])
        r["not_re"] = re.compile(r["not_with"]) if r.get("not_with") else None
    return d


def norm(name: str) -> str:
    """규칙 비교용 이름: 공백 제거, 구분 기호 통일, 끝의 '부문·사업·등·류' 제거."""
    s = re.sub(r"\s+", "", name or "")
    s = re.sub(r"[,，、/ㆍ]", "·", s)
    s = re.sub(r"(부문|사업부|사업|등|류|계)$", "", s)
    return s


def tokens(name: str) -> list[str]:
    """'DX 부문 > TV, 모니터 등' → ['DX 부문', 'TV', '모니터']. 이름 전체도 마지막에 둔다."""
    out = []
    for part in (name or "").split(" > "):
        for p in re.split(r"\s*(?:,|，|、|/|\s및\s)\s*", part):
            p = re.sub(r"\s*(등|외|外)\s*$", "", p.strip())
            if p:
                out.append(p)
    return out


def match_rules(text: str, rules: dict, context: str = "") -> list[dict]:
    """토큰마다 규칙을 적용한다. not_with가 문맥(같은 행)에 있으면 제외한다.

    한 토큰에 여러 규칙이 걸리면 한국어 복합명사의 중심어(뒤쪽)에 걸린 규칙 하나만 쓴다.
    예: '의약품 유통체인' → 제약이 아니라 유통. 같은 매출을 두 단서에 이중으로 넣지 않기 위함이다.
    """
    hits = {}
    for tok in tokens(text) or [text]:
        n = norm(tok)
        found = []
        for r in rules["rules"]:
            m = r["re"].search(n)
            if m and not (r["not_re"] and r["not_re"].search(context + " " + text)):
                found.append((m.end(), m.end() - m.start(), r))
        if found:
            _, _, r = max(found, key=lambda x: (x[0], x[1]))
            hits.setdefault(r["id"], (r, tok))
    return list(hits.values())


def match_path(name: str, rules: dict, context: str = "") -> list[dict]:
    """'상위 > 하위 > 제품' 경로는 가장 아래 단계부터 규칙을 적용하고, 걸리는 단계에서 멈춘다.

    상위 구분('의약품 등')은 하위에 단서가 없을 때만 쓴다. 한 행이 상·하위 단서에 동시에 들어가지 않는다.
    """
    for level in reversed((name or "").split(" > ")):
        hits = match_rules(level, rules, context + " " + name)
        if hits:
            return hits
    return []


def primary_breakdown(doc: dict) -> dict | None:
    """질문 설계에 쓸 대표 매출 구성. Finote 매출과 맞는 표를 우선하고, 지역·고객 표는 뒤로 둔다."""
    best, best_score = None, -1
    for b in doc["breakdowns"]:
        items = [r for r in b["rows"] if r["role"] == "item" and r.get("amount") is not None]
        if len(items) < 2 and not b.get("combined"):
            continue
        if b["kind"] in ("region", "customer"):
            continue  # 지역·거래처 표는 무엇을 파는지 알려주지 않는다
        score = KIND_RANK.get(b["kind"], 0) + min(len(items), 12) + (5 if b.get("combined") else 0)
        if b.get("scope_check") == "Finote 매출과 일치":
            score += 100
        elif b.get("scope_check", "").startswith("Finote 매출의 일부"):
            score -= 20
        if score > best_score:
            best, best_score = b, score
    return best


def load_review(path: Path | None) -> dict:
    if not path or not path.exists():
        return {}
    out = {}
    with open(path, encoding="utf-8-sig") as f:
        for r in csv.DictReader(f):
            out[(r["code"], r["candidate"])] = (r.get("review") or "").strip()
    return out


def fact(dim, value, status, *, share=None, basis="", evidence=None, review="수동 검토 필요", **extra):
    return {"dimension": dim, "value": value, "status": status, "share_pct": share, "basis": basis,
            "evidence": evidence or [], "review": review, **extra}


NEGATION = re.compile(r"해당\s*사항\s*(이\s*)?없|해당사항\s*없|없습니다\.?$|않습니다\.?$|참고하시기|참조하시기|기재하였습니다"
                      r"|산정(이|하기)\s*어렵|파악하기\s*어려")
PREDICATE = re.compile(r"(다|요|함|음|임)\.?$|니다")  # 제목·표 머리('마. 관련 법령 … 규제 등')는 문장 근거로 쓰지 않는다
SPLIT = re.compile(r"(?<=[다요함])\.\s+|\n")


LOW_EXPOSURE = {"경기 변동": re.compile(r"(덜|적게)\s*받|영향(이|을)?\s*(적|크지\s*않|없|미미|덜)|수요\s*탄력성이\s*낮|경기\s*방어")}


# 같은 낱말이 사업과 무관한 뜻으로 쓰인 문장(예: 사옥 건축허가)은 근거에서 뺀다
OFF_TOPIC = {"인허가·진입장벽": re.compile(r"건축\s*허가|허가서|착공|부지|공사|토지")}


def find_sentences(doc, keys, pattern, n=2, exclude=None):
    """해당 항목의 문장 중 패턴이 있고 부정·참조 문장이 아닌 것."""
    out = []
    for sec in doc["sections"]:
        if keys and sec["key"] not in keys:
            continue
        text = re.sub(r"\[표 [^\]]+\]\n(?:.*\|.*\n?)*", "\n", sec["text"])
        for sent in SPLIT.split(text):
            sent = sent.strip()
            if (20 <= len(sent) <= 320 and " | " not in sent and PREDICATE.search(sent) and re.search(pattern, sent)
                    and not NEGATION.search(sent) and not (exclude and exclude.search(sent))):
                out.append({"section": sec["title"], "sentence": sent[:220]})
                if len(out) >= n:
                    return out
    return out


GENERIC_NAME = re.compile(r"^(제품|상품|기타|용역|내수|수출|국내|해외|합계|소계|매출|기타거래처)$")


def classify(doc: dict, rules: dict, review: dict, approved_only: bool) -> dict:
    m = doc["meta"]
    code = m["code"]
    facts = []

    def allowed(cand: str) -> bool:
        d = review.get((code, cand), "")
        if d == "제외":
            return False
        return d == "승인" if approved_only else True

    # 1) 산업·사업 영역: 대표 매출 구성 항목(공시)에 규칙을 적용하고 단서별로 비중을 합친다
    pb = primary_breakdown(doc)
    lines, clue_rows = [], {}
    share_ok = bool(pb) and pb.get("scope_check") == "Finote 매출과 일치" and pb.get("sum_check", "").startswith("합계 일치")
    if pb:
        mt = pb.get("metrics") or {}
        unit = (pb.get("unit") or {}).get("multiplier")
        for r in pb["rows"]:
            if r["role"] != "item" or r.get("amount") is None:
                continue
            mv = mt.get(r["name"]) or {}
            multi = len(tokens(r["name"].split(" > ")[-1])) > 1
            ln = {"name": r["name"], "amount_eok": r.get("amount_eok"), "share_pct": r.get("ratio_calc"), "ratio_reported": r.get("ratio_reported"),
                  "op_eok": mv["op"] * unit / 1e8 if unit and mv.get("op") is not None else None,
                  "assets_eok": mv["assets"] * unit / 1e8 if unit and mv.get("assets") is not None else None,
                  "clues": [], "multi_product": multi}
            for rule, tok in match_path(r["name"], rules):
                if not allowed(tok):
                    continue
                ln["clues"].append(rule["clue"])
                clue_rows.setdefault(rule["clue"], {"rule": rule, "rows": []})["rows"].append((ln, tok))
            lines.append(ln)
    for clue, v in clue_rows.items():
        rows = v["rows"]
        uniq = {id(ln): ln for ln, _ in rows}.values()
        share = round(sum(ln["share_pct"] or 0 for ln in uniq), 2) if all(ln["share_pct"] is not None for ln in uniq) else None
        if not share_ok:
            share = None  # 전사 매출과 맞지 않거나 합계가 어긋난 표의 비중은 전사 비중이 아니다
        shared = [ln["name"] for ln in uniq if ln["multi_product"] or len(set(ln["clues"])) > 1]
        facts.append(fact("industry", clue, "규칙 기반 추론", share=share,
                          share_scope="해당 매출 행 전체(다른 제품·단서 포함)" if shared else "해당 매출 행",
                          basis=f"{v['rule']['id']} ↔ " + "; ".join(f"'{tok}'({ln['name'][:40]})" for ln, tok in rows[:4]) + f" · 표 {pb['table_id']}"))
    seen = set(clue_rows)
    for p in doc["products"]:
        if p["judgement"] not in ("제품·서비스 후보", "사업부문 후보") or not allowed(p["name"]):
            continue
        ctx = " ".join(s_.get("context", "") for s_ in p["sources"])
        for rule, tok in match_rules(p["name"], rules, ctx):
            if rule["clue"] in seen:
                continue
            seen.add(rule["clue"])
            src = p["sources"][0]
            facts.append(fact("industry", rule["clue"], "규칙 기반 추론", basis=f"{rule['id']} ↔ 제품 후보 '{p['name']}' ({src['table_id']} {src['row']}행) · 매출 비중 미확인"))
    rents = [r for r in doc["kv_records"] if r.get("annual_rent_eok") is not None]
    if rents:
        tot = sum(r["annual_rent_eok"] for r in rents)
        facts.append(fact("industry", "임대", "공시 기반 계산", basis=f"보유 자산 표 {len(rents)}개의 연간임대료 합 {tot:,.1f}억 원", review="검토 불필요(공시 수치)"))
        facts.append(fact("revenue_model", "임대료", "공시 기반 계산", basis=f"자산별 연간임대료 합 {tot:,.1f}억 원 · 원문 표기는 연간, 보고 기간 매출과 기간이 다를 수 있음"))
    assets = [p for p in doc["products"] if p["judgement"] in ("임대 자산 후보", "보유 부동산 후보(임대 여부 미확인)")]
    if assets and not rents:
        leased = sum(p["judgement"] == "임대 자산 후보" for p in assets)
        facts.append(fact("industry", "부동산 임대" if leased else "부동산 보유", "규칙 기반 추론",
                          basis=f"보유 부동산 표 {len(assets)}개(임차인·임대 항목 확인 {leased}개) · 매출 비중 미확인"))
    if not any(f["dimension"] == "industry" for f in facts):
        facts.append(fact("industry", "미확인", "수동 검토 필요", basis="규칙과 일치하는 매출 항목·제품 후보 없음"))

    by_kind = {}
    for b in doc["breakdowns"]:
        by_kind.setdefault(b["kind"], b)
    table_kinds = {t["kind"] for t in doc.get("table_index", [])}

    # 2) 고객 유형: 거래처 표(공시)와 매출·영업 항목의 판매 경로 문장(추론)
    cust = by_kind.get("customer")
    if cust:
        items = sorted([r for r in cust["rows"] if r["role"] == "item" and r.get("amount") is not None], key=lambda r: -r["amount"])
        if items and not GENERIC_NAME.match(re.sub(r"\s+", "", items[0]["name"].split(" > ")[-1])):
            top = items[0]
            facts.append(fact("customer_type", f"최대 거래처 {top['name']}", "공시 확인", share=top.get("ratio_calc"),
                              basis=f"{cust['table_id']} 거래처별 매출 · 비중은 공시 기반 계산 · {cust.get('scope_check')}", review="검토 불필요(공시 수치)"))
            if (top.get("ratio_calc") or 0) >= 50:
                facts.append(fact("external", "특정 고객 의존도 높음", "공시 기반 계산", share=top.get("ratio_calc"),
                                  basis=f"최대 거래처 비중 {top.get('ratio_calc')}% ≥ 50%"))
    for label, pat in [("B2C", r"소비자에게|일반\s*소비자|개인\s*고객|가입자|회원\s*수|고객\s*수"),
                       ("B2B", r"주요\s*매출처는|고객사|B2B|OEM|완성차\s*(업체|업계|회사)(에|로|를\s*대상)|기업\s*고객|도매상|거래처에\s*(납품|판매)"),
                       ("B2G", r"방위사업청|국방부|정부\s*(발주|조달)|관공서|공공기관에\s*(납품|판매)"),
                       ("B2B2C(광고주·이용자)", r"광고주"),
                       ("B2C(직영 판매망)", r"직영\s*(지점|영업소|매장|점포)")]:
        ev = find_sentences(doc, ("sales", "operations", "products"), pat)
        if ev:
            facts.append(fact("customer_type", label, "규칙 기반 추론", basis=f"매출·영업 항목 문장에서 '{pat}' 검색", evidence=ev))
    # 판매경로 표: '… → 소비자' 같은 셀이 있으면 최종 고객 근거로 쓴다
    chan_ids = {t["id"] for t in doc.get("table_index", []) if t["kind"] == "channel"}
    for t in doc["tables"]:
        if t["id"] not in chan_ids:
            continue
        cells = " ".join(c for r in t["rows"] for c in dict.fromkeys(r))
        for label, pat in [("B2C", r"소비자|Retailer|소매"), ("B2B", r"B2B|OEM|도매|Distributor")]:
            mm = re.search(pat, cells)
            if mm and not any(f["dimension"] == "customer_type" and f["value"] == label and f["status"] == "공시 확인" for f in facts):
                facts.append(fact("customer_type", label, "공시 확인", basis=f"판매경로 표 {t['id']}({t['heading']})에 '{mm.group(0)}' 표기",
                                  review="검토 불필요(표 원문)"))
    for ch in doc.get("channel_shares", []):
        confirmed = ch.get("status", "").startswith("공시 확인")
        for sh in ch["shares"]:
            facts.append(fact("sales_channel", sh["path"], "공시 확인" if confirmed else "수동 검토 필요", share=sh["share_pct"],
                              basis=f"판매경로 표 {ch['table_id']}({ch['heading'][:30]}) · {ch['sum_check']} · {ch.get('status', '')}",
                              review="검토 불필요(공시 수치)" if confirmed else "수동 검토 필요"))
    if not any(f["dimension"] == "customer_type" for f in facts):
        facts.append(fact("customer_type", "미확인", "수동 검토 필요", basis="거래처 표·판매 경로 문장 근거 없음"))

    # 3) 수익 창출 방식: 대표 매출 구성 항목 이름(비중 포함)
    model_rules = [("이자수익", r"이자수익|대출채권수익|할부금융|^리스$|리스수익|리스료"), ("수수료", r"수수료|중개"), ("광고료", r"광고|서치플랫폼"),
                   ("카드 수익", r"카드수익|신용카드"), ("구독료", r"구독|멤버십"), ("임대료", r"임대"), ("라이선스·로열티", r"로열티|라이선스"),
                   ("제품·상품 판매(구분 없음)", r"^제ㆍ상품$|^제·상품$"), ("제품 판매", r"^제품$"), ("상품 유통", r"^상품$"), ("용역·서비스", r"용역")]
    # Finote 매출과 맞는 표는 비중을 쓰고, 일부 범위 표(자회사·별도 기준)는 비중 없이 근거만 남긴다
    model_tables = [b for b in [pb] + [x for x in doc["breakdowns"] if x["kind"] in ("sales_type", "fin_income", "product", "segment")] if b]
    model_tables.sort(key=lambda b: (b.get("scope_check") != "Finote 매출과 일치", b["kind"] not in ("sales_type", "fin_income")))
    for b in model_tables:
        whole = b.get("scope_check") == "Finote 매출과 일치"
        for label, pat in model_rules:
            rows = [r for r in b["rows"] if r["role"] == "item" and any(re.search(pat, norm(t)) for t in tokens(r["name"]))]
            if rows and not any(f["dimension"] == "revenue_model" and f["value"] == label for f in facts):
                share = round(sum(r.get("ratio_calc") or 0 for r in rows), 2) if whole else None
                if share is not None and share > 100.5:  # 같은 행이 여러 유형을 함께 적은 경우(예: '제ㆍ상품,용역 및기타매출')
                    share = None
                facts.append(fact("revenue_model", label, "규칙 기반 추론", share=share,
                                  basis=f"{b['table_id']}{'' if whole else '(일부 범위: ' + (b.get('heading') or b.get('scope') or '') [:30] + ')'} 항목 "
                                        + ", ".join(r["name"][:30] for r in rows[:3])))
    for label, pat in [("광고료", r"광고"), ("수수료", r"수수료|중개"), ("구독료", r"구독|멤버십"), ("라이선스·로열티", r"로열티|라이선스")]:
        hits = [p for p in doc["products"] if p["judgement"] == "제품·서비스 후보" and re.search(pat, p["name"])]
        if hits and not any(f["dimension"] == "revenue_model" and f["value"] == label for f in facts):
            src = hits[0]["sources"][0]
            facts.append(fact("revenue_model", label, "규칙 기반 추론", basis=f"제품·서비스 후보 '{hits[0]['name']}' ({src['table_id']} {src['column']}) · 매출 비중 미확인"))
    if "orders" in table_kinds:
        ev = find_sentences(doc, ("sales",), r"수주\s*(잔고|총액|금액|실적)|신규\s*수주|계약\s*(체결|금액)")
        facts.append(fact("revenue_model", "프로젝트 수주(일부)", "규칙 기반 추론", basis="'수주상황' 표 있음 · 매출 비중 미확인", evidence=ev))
    if not any(f["dimension"] == "revenue_model" for f in facts):
        facts.append(fact("revenue_model", "미확인", "수동 검토 필요"))

    # 4) 수요 발생 구조: 사업 단서의 검토 소재(질문 소재 후보)
    for f in [x for x in facts if x["dimension"] == "industry" and x["value"] != "미확인"]:
        topic = next((r["topic"] for r in rules["rules"] if r["clue"] == f["value"]), "재계약" if f["value"] == "임대" else None)
        if topic:
            facts.append(fact("demand", topic, "규칙 기반 추론", share=f["share_pct"], basis=f"사업 단서 '{f['value']}'의 검토 소재"))
    if not any(f["dimension"] == "demand" for f in facts):
        facts.append(fact("demand", "미확인", "수동 검토 필요"))

    # 5) 경쟁 · 6) 비용·자산 · 7) 외부 환경: 문장 근거가 있을 때만 후보로 둔다
    for dim, keys, pairs in [
        ("competition", ("other", "overview", "contracts_rnd"), [("기술력", r"기술력|특허|기술\s*경쟁"), ("브랜드", r"브랜드\s*(인지도|파워|가치|경쟁)"),
                                                               ("가격", r"가격\s*경쟁"), ("점유율·규모", r"점유율|규모의\s*경제|시장\s*지위"),
                                                               ("인허가·진입장벽", r"인허가|(?<!특)허가|면허|진입\s*장벽|본인가|인가를|인가\s*(요건|취득|기준)")]),
        ("cost_asset", ("materials", "facilities"), [("생산설비 보유", r"생산\s*능력|가동률|설비\s*투자|공장"), ("원재료 매입", r"원재료"),
                                                     ("연구개발 투자", r"연구\s*개발\s*비")]),
        ("external", ("risk", "other", "overview"), [("환율", r"환율"), ("금리", r"금리|이자율"), ("원자재 가격", r"원자재|원재료\s*(가격|비용|매입)|(유가|원유\s*가격)[^.]{0,40}(원가|비용|매입|부담)"),
                                                     ("정부 규제", r"규제|관계\s*법령"), ("관세·무역", r"관세|무역\s*(분쟁|규제|장벽)|수출\s*규제"),
                                                     ("경기 변동", r"경기\s*(변동|민감|침체|둔화|흐름)")]),
    ]:
        for label, pat in pairs:
            ev = find_sentences(doc, keys, pat, n=4 if label in LOW_EXPOSURE else 2, exclude=OFF_TOPIC.get(label))
            low = [e for e in ev if label in LOW_EXPOSURE and LOW_EXPOSURE[label].search(e["sentence"])]
            ev = [e for e in ev if e not in low][:2]
            if ev:
                facts.append(fact(dim, label, "규칙 기반 추론", basis=f"'{pat}' 문장", evidence=ev))
            if low:
                facts.append(fact(dim, f"{label} 영향 작음(회사 설명)", "규칙 기반 추론", basis=f"'{pat}' 문장 중 영향이 작다는 표현", evidence=low[:2]))
        if not any(f["dimension"] == dim for f in facts):
            facts.append(fact(dim, "미확인", "수동 검토 필요", basis="해당 항목 문장 근거 없음"))
    region = by_kind.get("region")
    if region:
        exp = sum((r.get("ratio_calc") or 0) for r in region["rows"] if r["role"] == "item" and re.search(r"수출|해외|미주|유럽|중국|아시아|미국|일본", r["name"]))
        facts.append(fact("external", f"해외 매출 비중 {exp:.1f}%", "공시 기반 계산", share=round(exp, 1),
                          basis=f"{region['table_id']} 지역별 매출 · 기준 {region['scope']} · Finote 매출 대비 {region.get('vs_finote_sales')}",
                          review="기준(연결/별도) 확인 필요" if region.get("scope_check") != "Finote 매출과 일치" else "검토 불필요(공시 수치)"))
    # 8) 성장 단계: 공시 문장만으로 판정하지 않는다
    facts.append(fact("stage", "미확인", "수동 검토 필요", basis="성장 단계는 여러 해 실적과 해석이 필요해 이번 범위에서 판정하지 않음"))

    unknown = [DIM_KO[d] for d in DIMENSIONS if all(f["value"] == "미확인" for f in facts if f["dimension"] == d)]
    return {"code": code, "name": m["name"], "rcept_no": m["rcept_no"], "classifier_version": CLASSIFIER_VERSION, "rules_version": rules["version"],
            "primary_breakdown": {"table_id": pb["table_id"], "kind": pb["kind"], "scope_check": pb.get("scope_check"), "lines": lines} if pb else None,
            "facts": facts, "unknown_dimensions": unknown}


def main(argv=None):
    ap = argparse.ArgumentParser(description="Finote 다차원 기업분류 후보 생성")
    ap.add_argument("--in", dest="inp", default="out")
    ap.add_argument("--out", default=None)
    ap.add_argument("--rules", default=str(HERE / "rules.json"))
    ap.add_argument("--review", default=None, help="product_candidates.csv 형식의 검토 파일(review 열: 승인/제외)")
    ap.add_argument("--approved-only", action="store_true")
    args = ap.parse_args(argv)
    inp, out = Path(args.inp), Path(args.out or args.inp)
    rules = load_rules(Path(args.rules))
    review = load_review(Path(args.review) if args.review else None)
    results = []
    for f in sorted((inp / "companies").glob("*.json")):
        results.append(classify(json.loads(f.read_text(encoding="utf-8")), rules, review, args.approved_only))
    out.mkdir(parents=True, exist_ok=True)
    (out / "classification.json").write_text(json.dumps(results, ensure_ascii=False, indent=1), encoding="utf-8")
    with open(out / "classification.csv", "w", newline="", encoding="utf-8-sig") as fh:
        w = csv.writer(fh)
        w.writerow(["code", "name", "rcept_no", "dimension", "dimension_ko", "value", "share_pct", "status", "review", "basis", "evidence", "rules_version"])
        for r in results:
            for f in r["facts"]:
                w.writerow([r["code"], r["name"], r["rcept_no"], f["dimension"], DIM_KO[f["dimension"]], f["value"], f["share_pct"] if f["share_pct"] is not None else "",
                            f["status"], f["review"], f["basis"], " / ".join(f"[{e['section']}] {e['sentence']}" for e in f["evidence"]), r["rules_version"]])
    print(f"분류 후보 {len(results)}개사 → {out / 'classification.csv'}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
