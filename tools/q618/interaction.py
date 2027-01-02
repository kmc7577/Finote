"""Q6.18 or Q6.33 personal preview only. No external requests, credentials or real feedback."""
import sys
from playwright.sync_api import sync_playwright, expect

BASE = "http://127.0.0.1:3000/" + ("q633/" if "--q633" in sys.argv else "q618/")
expect.set_options(timeout=60000)


def review(browser, width, height):
    ctx = browser.new_context(viewport={"width": width, "height": height},
                              is_mobile=True, has_touch=True, locale="ko-KR",
                              service_workers="block", reduced_motion="reduce")
    p = ctx.new_page()
    p.set_default_timeout(60000)
    errors, delayed = [], []
    p.on("pageerror", lambda error: errors.append(str(error)))
    slow = fail = True

    def serve(route):
        nonlocal fail
        req = route.request
        if req.method != "GET" or not req.url.startswith(BASE):
            errors.append("unexpected outbound request")
            return route.abort()
        if slow and req.resource_type == "script":
            delayed.append(route)
            return
        if fail and "/engine/studies/" in req.url:
            fail = False
            return route.fulfill(status=503, body="unavailable")
        route.continue_()

    def btn(name):
        return p.get_by_role("button", name=name, exact=True).first

    ctx.route("**/*", serve)
    p.goto(BASE, wait_until="commit")
    field = p.locator("#home-search")
    field.fill("초코파이")
    assert delayed
    slow = False
    for request in delayed:
        request.continue_()
    results = p.locator('ul[aria-label="검색 결과"] a')
    expect(results).to_have_count(1)
    expect(field).to_have_value("초코파이")
    field.fill("없는회사987654321")
    expect(results).to_have_count(0)
    field.press("Escape")
    expect(field).to_have_value("")
    expect(field).to_be_focused()
    field.fill("삼성전자")
    expect(results.first).to_contain_text("삼성전자")
    results.first.tap()
    btn("다시 시도").tap()
    btn("답하러 가기").tap()
    assert not fail
    for i, pick in enumerate([3, 1] * 3):
        p.locator("main .naru-answers button").nth(pick).tap()
        btn("다음 질문" if i < 5 else "내 전망 보기").tap()
    steps = p.locator("[data-sales-steps]").first
    steps.locator("xpath=ancestor::details/summary").tap()
    expect(steps.locator("dd")).to_have_text(
        ["373.46조 원", "+67.94조 원", "−80.34조 원", "361.05조 원"])
    btn("비교기업 고르기").tap()
    peers = p.get_by_role("group", name="비교기업 선택").locator("button")
    expect(peers.first).to_contain_text("SK하이닉스")
    peers.first.tap()
    hero = p.locator(".naru-share-value").first
    expect(hero).to_have_text("190,639원")
    p.locator("#hard-question").select_option(index=4)
    btn("이 답이 만든 차이 다시 보기").tap()
    item = p.locator("#impact-list li").filter(has=p.locator("select")).nth(3)
    control = item.locator("select")
    control.focus()
    control.select_option("0")
    expect(hero).to_have_text("175,583원")
    expect(item.locator('[role="status"]').first).to_contain_text("15,056원")
    expect(item).to_contain_text("24,670원")
    expect(control).to_be_focused()
    undo = btn("이전 답으로 되돌리기")
    expect(undo).to_be_in_viewport(ratio=0.98)
    p.keyboard.press("Tab")
    expect(undo).to_be_focused()
    p.keyboard.press("Enter")
    expect(hero).to_have_text("190,639원")
    expect(control).to_be_focused()
    expect(control).to_have_value("1")
    assert p.evaluate("document.documentElement.scrollWidth<=innerWidth+1")
    assert not errors, errors
    ctx.close()
    print(width, height, "OK", flush=True)


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path="/usr/bin/chromium",
                                     args=["--disable-background-networking"])
        for viewport in [(320, 660), (844, 390)]:
            review(browser, *viewport)
        browser.close()
