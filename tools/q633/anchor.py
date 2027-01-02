"""Check the actual control position, independently from synthetic layout shift totals."""
from playwright.sync_api import sync_playwright, expect

BASE='http://127.0.0.1:3000/q633/'
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--disable-background-networking'])
    expect.set_options(timeout=30000)
    for w,h in [(320,660),(390,844),(768,1024),(1280,844)]:
        ctx=browser.new_context(viewport={'width':w,'height':h},has_touch=w<=768,
                                is_mobile=w<=768,reduced_motion='reduce',service_workers='block')
        ctx.route('**/*',lambda r:r.continue_() if r.request.method=='GET' and r.request.url.startswith(BASE) else r.abort())
        p=ctx.new_page()
        p.goto(BASE+'analyze/#ss',wait_until='domcontentloaded')
        def button(name):
            return p.get_by_role('button',name=name,exact=True).first
        button('답하러 가기').click()
        for i,j in enumerate([3,1]*3):
            p.locator('main .naru-answers button').nth(j).click()
            button('다음 질문' if i<5 else '내 전망 보기').click()
        button('비교기업 고르기').click()
        p.get_by_role('group',name='비교기업 선택').locator('button').first.click()
        hero=p.locator('.naru-share-value').first
        expect(hero).to_have_text('190,639원')
        p.locator('#hard-question').select_option(index=4)
        button('이 답이 만든 차이 다시 보기').click()
        sel=p.locator('#impact-list select').nth(3)
        expect(sel).to_be_visible()
        p.evaluate("document.fonts.ready")
        sel.focus()
        def top():
            p.evaluate('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(true))))')
            return round(sel.bounding_box()['y'],1)
        before=top()
        sel.select_option('0')
        expect(hero).to_have_text('175,583원')
        undo=button('이전 답으로 되돌리기')
        expect(undo).to_be_in_viewport(ratio=.98)
        expect(sel).to_be_focused()
        after=top()
        p.keyboard.press('Tab')
        expect(undo).to_be_focused()
        p.keyboard.press('Enter')
        expect(hero).to_have_text('190,639원')
        expect(sel).to_be_focused()
        restored=top()
        print(w,before,after,restored,flush=True)
        assert max(abs(after-before),abs(before-restored))<=1
        ctx.close()
    browser.close()
