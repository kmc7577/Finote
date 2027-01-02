"""Run python3 -Bu tools/q598/journey.py qa/q598 against a local /q598/ build."""
import functools
import http.server
import json
import os
import re
import sys
import threading
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright


PREFIX = "/q598/"
MEMO = "다음 분기에 과자 판매량 확인"


class Site(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def send_head(self):
        path = urlsplit(self.path).path
        if not path.startswith(PREFIX):
            return self.send_error(404)
        self.path = self.path[len(PREFIX) - 1:]
        file = Path(self.translate_path(self.path)).resolve()
        if not file.is_relative_to(self.directory):
            return self.send_error(404)
        return super().send_head()

    def list_directory(self, path):
        return self.send_error(404)


def journey(page, site):
    def button(name):
        return page.get_by_role("button", name=name, exact=True)

    def company():
        page.locator("#company-search").fill("오리온")
        page.locator('ul[aria-label="검색 결과"] a[href="#d271560"]').click()
        expect(page.locator("main")).to_contain_text("실적 질문 2개")

    def library():
        page.get_by_role("link", name="내 분석으로", exact=True).click()
        expect(page.get_by_role("heading", name="내 분석과 메모", exact=True)).to_be_visible()

    def records():
        # Only records this test created in the isolated browser context.
        return page.evaluate("""() => JSON.parse(localStorage.getItem('naru-analysis-library-v1'))?.entries ?? []""")

    def check_report(first):
        expect(page.locator("[data-outcome]")).to_contain_text("비교기업 · 기본 비중")
        expect(button("PDF 내려받기")).to_be_enabled()
        if not impacts.locator("select").first.is_visible():
            impacts.locator(":scope > summary").click()
        expect(selects).to_have_count(2)
        expect(selects.nth(0)).to_have_value(str(first))
        expect(selects.nth(1)).to_have_value("1")
        expect(impacts.locator("section[aria-busy]").first).to_have_attribute("aria-busy", "false")
        value = impacts.locator('[role="status"] > b').first.inner_text()
        assert re.fullmatch(r"[\d,]+원", value), value
        expect(page.locator("main p").filter(has_text=re.compile("^내 예상 한 주 가치$"))
               .locator("xpath=following-sibling::p[1]")).to_have_text(value)
        return value

    def change(before):
        selects.first.select_option("4")
        expect(undo).to_be_visible()
        after = check_report(4)
        status = impacts.get_by_role("status").filter(has=undo)
        expect(status).to_contain_text("영업이익")
        expect(status).to_contain_text(f"예상 한 주 가치 {before} → {after}")
        assert int(after[:-1].replace(",", "")) > int(before[:-1].replace(",", "")), (before, after)
        return after

    impacts = page.locator("#impact-list")
    selects = impacts.locator("select")
    undo = button("이전 답으로 되돌리기")
    choices = page.locator("main .naru-answers button")
    page.goto(site,wait_until="domcontentloaded")
    search=page.locator("#home-search")
    for query,href in [("갤럭시","ss"),("２７１５６０","d271560"),("초코파이","d271560")]:
        search.fill(query)
        result=page.locator('ul[aria-label="검색 결과"] a').first
        expect(result).to_have_attribute('href',re.compile('#'+href+'$'))
        assert query not in page.url
    result.click()
    expect(button("답하러 가기")).to_be_enabled()
    page.get_by_role("link", name="다른 회사", exact=True).click()
    company()
    button("답하러 가기").tap()
    choices.nth(3).tap()
    expect(button("다음 질문")).to_be_enabled()
    for width,height in [(844,390),(320,670),(390,844)]:
        page.set_viewport_size({"width":width,"height":height})
        expect(choices.nth(3)).to_have_attribute("aria-pressed","true")
        assert page.evaluate("document.documentElement.scrollWidth<=innerWidth+1"),width
    page.reload(wait_until="domcontentloaded")
    expect(choices.nth(3)).to_have_attribute("aria-pressed", "true")
    page.get_by_role("link", name="다른 회사", exact=True).click()
    company()
    button("2번부터 이어하기").click()
    expect(button("내 전망 보기")).to_be_disabled()
    choices.nth(1).click()
    button("내 전망 보기").click()
    button("비교기업 고르기").click()
    button("건너뛰기").click()
    original = check_report(3)
    changed = change(original)
    undo.click()
    expect(undo).to_have_count(0)
    assert check_report(3) == original
    print(f"오리온 · 이어하기, 비교 건너뛰기, 수정과 복원 {original} → {changed} → {original}")

    assert records() == []
    page.locator("#understanding").select_option("understand:partly")
    expect(page.get_by_text("결과는 알겠지만 이유가 헷갈려요",exact=True)).to_be_visible()
    button("내 분석에 저장").click()
    expect(button("저장 완료")).to_be_disabled()
    saved, = records()
    assert saved["analysis"]["choice"] == "skip" and saved["note"] == ""
    page.get_by_role("textbox", name="내 메모", exact=True).fill(MEMO)
    button("메모 저장").click()
    expect(button("저장 완료")).to_be_disabled()
    source, = records()
    assert source == {**saved, "note": MEMO}
    library()
    page.get_by_text("설문 응답 1건",exact=True).click()
    expect(page.get_by_text("오리온 · 결과 이해도",exact=False)).to_be_visible()
    with page.expect_download() as event:
        button("설문 응답 내보내기").click()
    payload=Path(event.value.path()).read_text()
    exported=json.loads(payload)["responses"]
    assert len(exported)==1 and exported[0]["id"]=="understand:partly" and MEMO not in payload
    print("제품 검색과 이해도 단독 응답 내보내기 확인")
    expect(button("분석 다시 열기")).to_have_count(1)
    expect(page.get_by_text(MEMO, exact=True)).to_be_visible()
    button("분석 다시 열기").click()
    expect(page).to_have_url(re.compile(r"#saved/[^/]+/.+/d271560/5$"))
    assert check_report(3) == original
    assert change(original) == changed
    button("내 분석에 저장").click()
    library()
    expect(button("분석 다시 열기")).to_have_count(2)
    copy, unchanged = records()
    assert unchanged == source and copy["id"] != source["id"]
    assert copy["analysis"]["value"] > source["analysis"]["value"]
    for amount in [original, changed]:
        expect(page.get_by_text(f"예상 한 주 가치 {amount}", exact=True)).to_be_visible()
    print("보관함 · 메모는 동일 기록에 반영, 재열기 후 바꾼 답은 별도 사본으로 저장")

    page.get_by_role("link", name="회사 고르기", exact=True).click()
    company()
    expect(button("내 전망 보기")).to_be_enabled()
    page.once("dialog", lambda d: d.dismiss())
    button("새로 시작").click()
    expect(button("내 전망 보기")).to_be_enabled()
    page.once("dialog", lambda d: d.accept())
    button("새로 시작").click()
    expect(button("다음 질문")).to_be_disabled()
    page.reload(wait_until="domcontentloaded")
    expect(button("다음 질문")).to_be_disabled()
    expect(page.locator('main .naru-answers [aria-pressed="true"]')).to_have_count(0)
    choices.nth(3).click()
    button("다음 질문").click()
    expect(button("내 전망 보기")).to_be_disabled()
    expect(page.locator('main .naru-answers [aria-pressed="true"]')).to_have_count(0)
    assert records() == [copy, source]
    print("새로 시작 · 취소와 초기화, 새로고침 뒤 두 질문의 선택 해제 및 저장본 보존")

    catalog=json.loads(Path("landing/lib/active-catalog.json").read_text())
    full=json.loads(Path("landing/lib/company-index.json").read_text())["issuers"]
    outside=next(row[1] for row in full if row[1] not in catalog and re.fullmatch(r"\d{6}", row[1]))
    page.goto(site+"analyze/#d"+outside)
    expect(page.get_by_text("베타에 포함되지 않은 분석이에요",exact=True)).to_be_visible()
    page.get_by_role("link",name="분석할 회사 찾기").click()
    links=page.locator('ul[aria-label="제품별 분석 기업"] a')
    expect(links).to_have_count(len(catalog))
    ids=links.evaluate_all("links=>links.map(el=>el.hash.slice(1))")
    by_id={row[0]:row[1] for row in full}
    assert len(catalog)==200 and {by_id[key] for key in ids}==set(catalog)
    search=page.locator("#company-search")
    search.fill(outside)
    expect(page.get_by_text("분석할 수 있는 회사에서 찾지 못했어요.",exact=False)).to_be_visible()
    print("200개사 목록 일치 · 미지원 회사의 검색과 직접 접근 확인")


def main():
    root = Path(sys.argv[1]).resolve(strict=True)
    assert (root/"analyze"/"index.html").is_file(), root
    handler = functools.partial(Site, directory=str(root))
    with http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler) as server, sync_playwright() as pw:
        site = f"http://127.0.0.1:{server.server_port}{PREFIX}"
        browser = pw.chromium.launch(executable_path=os.getenv("CHROMIUM", "/usr/bin/chromium"))
        threading.Thread(target=server.serve_forever, daemon=True).start()
        try:
            ctx = browser.new_context(viewport={"width": 390, "height": 844},
                                      reduced_motion="reduce", has_touch=True, service_workers="block")
            ctx.route("**/*", lambda r: r.continue_() if r.request.url.startswith(site) else r.abort())
            page = ctx.new_page()
            page.set_default_timeout(20000)
            errors = []
            page.on("pageerror", lambda error: errors.append(str(error)[:180]))
            try:
                journey(page, site)
                assert not errors, errors
            except Exception:
                print(page.url, page.locator("main").inner_text()[:400], errors)
                raise
            finally:
                ctx.close()
        finally:
            browser.close()
            server.shutdown()


if __name__ == "__main__":
    main()
