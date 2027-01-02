"""Touch, rotation and split window checks on a local build, isolated from existing storage."""
import asyncio
import sys
from playwright.async_api import async_playwright

async def exercise(browser, url, issuer):
    ctx = await browser.new_context(has_touch=True, is_mobile=True, reduced_motion='reduce',
                                    viewport={'width':390, 'height':844})
    await ctx.route('**/*',lambda r:r.continue_() if r.request.url.startswith(url) else r.abort())
    page = await ctx.new_page()
    errors = []
    page.on('pageerror', lambda exc: errors.append(str(exc)))
    def button(label):
        return page.get_by_role('button', name=label, exact=True)

    async def bounds(w,h):
        await page.set_viewport_size({'width': w, 'height': h})
        await page.wait_for_timeout(220)
        assert await page.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), (w,h)
        assert await page.locator('button[aria-pressed=true]').count() == 1

    await page.goto(url+'analyze/#'+issuer)
    await button('답하러 가기').tap()
    choices = page.get_by_role('group').first.locator('button')
    await choices.nth(3).tap()
    next_btn = button('다음 질문')
    await page.wait_for_function("Array.from(document.querySelectorAll('button')).some(x=>x.innerText==='다음 질문' && !x.disabled)")
    await page.wait_for_timeout(350)
    pos = await next_btn.bounding_box()
    assert pos['y']+pos['height'] <= 845, (issuer,pos)
    for size in [(844,390), (375,680), (320,568)]:
        await bounds(*size)
    await page.reload()
    await choices.nth(3).wait_for()
    assert await choices.nth(3).get_attribute('aria-pressed') == 'true'
    await choices.nth(1).tap()
    await bounds(390,844)
    assert await choices.nth(1).get_attribute('aria-pressed') == 'true'
    await next_btn.tap()
    await page.get_by_text('질문 2 /',exact=False).first.wait_for()
    assert not errors, errors
    print(issuer,'touch, rotation, split, reload, change, next OK', flush=True)
    await ctx.close()

async def main():
    url = sys.argv[1].rstrip('/')+'/'
    async with async_playwright() as api:
        browser = await api.chromium.launch(executable_path='/usr/bin/chromium', headless=True)
        for issuer in ('d035720','ss','d471820','d036580','d030200','d189690'):
            await exercise(browser,url,issuer)
        await browser.close()

if __name__ == '__main__':
    asyncio.run(main())
