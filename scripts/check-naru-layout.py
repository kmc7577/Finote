"""Local Chromium smoke test. Run with the URL of dist/ and the Chromium executable."""
import sys
from playwright.sync_api import sync_playwright


def widths(page, stage):
    for w, h, zoom in [(320, 640, 100), (390, 844, 100), (844, 390, 100),
                       (768, 1024, 200), (320, 640, 200), (1280, 960, 100)]:
        page.set_viewport_size(dict(width=w, height=h))
        page.evaluate("z => document.documentElement.style.fontSize=z+'%'", zoom)
        page.evaluate("() => new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))")
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+1'), (stage, w, zoom)
    page.set_viewport_size(dict(width=390, height=844))


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=sys.argv[2])
    page = browser.new_page()
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(sys.argv[1])
    widths(page, 'home')
    page.locator('.naru-search').focus()
    page.keyboard.press('Enter')
    widths(page, 'search')
    page.locator('#available').check()
    page.locator('#query').fill('323410')
    assert not page.locator('#hits .found').count()
    page.locator('#query').fill('오리온')
    page.locator('#query').press('Enter')
    widths(page, 'company')
    page.locator('.naru-entry button').click()
    widths(page, 'question')
    for i in [3, 2, 2, 2, 2]:
        assert not page.locator('.naru-result').count()
        page.locator('[data-op=choose]').nth(i).click()
    assert '218,787원' in page.locator('.naru-result').inner_text()
    widths(page, 'report')
    form = page.locator('.naru-feedback')
    assert form.locator('h3').all_text_contents() == ['초코파이·포카칩 같은 과자', '한 주 가치']
    assert form.locator('input').first.get_attribute('aria-label') == '1. 사는 사람 수 · 초코파이·포카칩 같은 과자'
    assert form.locator('input').last.bounding_box()['y'] - form.bounding_box()['y'] < 600
    form.locator('input').first.check()
    form.locator('select').select_option('word')
    form.locator('[type=submit]').click()
    page.reload()
    assert form.locator('input').first.is_checked()
    assert form.locator('select').input_value() == 'word'
    assert page.evaluate("JSON.parse(localStorage.getItem('naru-difficulty-v1-271560'))") == dict(
        code='271560', question='0-C-01', reason='word')
    form.locator('input').last.check()
    assert not form.locator('select').is_visible()
    form.locator('[name=skip]').click()
    assert not form.is_visible()
    page.locator('[data-op=save]').click()
    page.locator('header [data-value="5"]').click()
    widths(page, 'saved')
    for code in ['004170', '007070', '044450', '323410', '330590']:
        page.goto(sys.argv[1] + '#simple/d' + code)
        page.locator('.naru-entry').wait_for()
        assert '준비 중' in page.locator('.naru-entry').inner_text()
        assert not page.locator('[data-op=choose]').count()
        assert page.evaluate("state.visualReports[0].model.company") == '오리온'
    assert not errors, errors
    browser.close()
    print('6 screens × 6 widths/zoom settings, local feedback and 5 locked deep links passed')
