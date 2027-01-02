from playwright.sync_api import sync_playwright,expect
import time
BASE='http://127.0.0.1:3000/q633/'
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path="/usr/bin/chromium",args=["--disable-background-networking"])
 for segment in ('/engine/overview/','/engine/studies/'):
    ctx=b.new_context(viewport=dict(width=320,height=650),reduced_motion='reduce',service_workers='block')
    blocked=[];errors=[]
    def handle(r):
        req=r.request
        if req.method!="GET" or not req.url.startswith(BASE):
            errors.append(req.method)
            return r.abort()
        if segment in req.url and not blocked:
            blocked.append((r,time.monotonic()))
            return
        return r.continue_()
    ctx.route("**/*",handle)
    p=ctx.new_page()
    p.on("pageerror",lambda x:errors.append(str(x)))
    p.goto(BASE+'analyze/#ss',wait_until="domcontentloaded")
    def button(s):return p.get_by_role('button',name=s,exact=True).first
    start=button('답하러 가기')
    if 'overview' in segment:
        expect(start).to_be_visible(timeout=30000)
        assert blocked
        print('optional chart pending, ready',round(time.monotonic()-blocked[0][1],2))
        start.click()
        expect(p.locator('.naru-answers').first).to_be_visible(timeout=30000)
        blocked[0][0].continue_()
        p.wait_for_timeout(500)
        expect(p.locator('.naru-answers button')).to_have_count(7)
    else:
        retry=button('다시 시도')
        expect(retry).to_be_visible(timeout=45000)
        duration=time.monotonic()-blocked[0][1]
        print('indefinite input request, retry appeared',round(duration,2))
        assert duration>=14
        blocked[0][0].abort()
        retry.click()
        expect(start).to_be_visible(timeout=30000)
    p.wait_for_load_state('networkidle')
    assert not errors,errors
    print(segment,'OK')
    ctx.close()
 b.close()
