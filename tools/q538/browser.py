"""Local-only end-to-end check, with synthetic answers and no outbound requests.
Run from the repository root with a loopback preview base URL and a fresh output folder.
"""
import json
import re
import sys
from pathlib import Path
from urllib.parse import urlparse

import fitz
from playwright.sync_api import sync_playwright

url = sys.argv[1].rstrip('/') + '/'
assert urlparse(url).hostname == '127.0.0.1'
out = Path(sys.argv[2])
out.mkdir(exist_ok=True)
catalog = json.loads(Path('landing/lib/active-catalog.json').read_bytes())


def compact(text):
    return re.sub(r'\s+', '', text)


def exercise(browser, code, changed, width):
    key = code + ('-price' if changed else '')
    context = browser.new_context(viewport=dict(width=width, height=844),
                                  reduced_motion='reduce', accept_downloads=True)
    context.route('**/*', lambda route: route.continue_()
                  if route.request.url.startswith(url) and route.request.method == 'GET'
                  else route.abort())
    page = context.new_page()
    page.set_default_timeout(60000)
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.goto(url + 'analyze/#' + ('ss' if code == '005930' else 'd' + code))
    file = code + '-' + catalog[code]['digest'] + '.json'
    data = json.loads((Path('landing/public/engine/studies') / file).read_bytes())

    def button(label):
        return page.get_by_role('button', name=label, exact=True)

    button('답하러 가기').first.click()
    for i, q in enumerate(data['questions']):
        group = page.get_by_role('group', name=q['question'], exact=True)
        group.locator('button').nth(3 if changed and i == 3 else 2).click()
        button('내 전망 보기' if i+1 == len(data['questions']) else '다음 질문').click()
    chart = page.locator('ol[aria-label]').filter(has_text='예상 한 주 가치').first
    forecast = chart.inner_text()
    assert '확인' in forecast
    if code == '005930':
        for value in ('605.44조 원', '53.22조 원', '30조 원', '9.8조 원',
                      '848.2조 원' if changed else '831.73조 원'):
            assert value in forecast, forecast
        assert '177,229원' not in forecast and '180,740원' not in forecast
    if code == '000080':
        assert '기준 한 주당 이익' in forecast and '한 주당 이익(EPS)' in forecast
    if code == '123010':
        assert forecast.count('유상증자') == 1
    if code == '342870':
        assert '중앙값' in forecast
    chart.locator('..').screenshot(path=out / (key + '-forecast.png'))
    go = button('비교기업 고르기').or_(button('예상 한 주 가치 보기'))
    peer = go.inner_text() == '비교기업 고르기'
    go.click()
    if peer:
        button('건너뛰기').last.click()
    pdf = button('상세 리포트 PDF 받기')
    pdf.wait_for()
    first = page.locator('#q-title').inner_text()
    if code == '005930':
        assert ('180,740원' if changed else '177,229원') in first, first
    methods = [data['recommended']]
    if code == '005930' and not changed:
        methods += ['dcf', 'fcfe', 'rim', 'ddm', 'nav', 'pbr']
    for i, method in enumerate(methods):
        if i:
            control = page.locator('#method-' + method)
            if not control.is_visible():
                page.get_by_text('다른 평가법으로 보기', exact=True).click()
            control.click()
            page.locator('button[aria-pressed=true] #method-' + method).wait_for(state='attached')
            pdf.wait_for()
        display = page.locator('#q-title').inner_text()
        if method == data['recommended']:
            assert first == display
        rows = chart.locator('li').all_inner_texts()
        assert len(rows) >= 3 and re.search(r'[0-9,]+원', display)[0] in rows[-1], rows
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
        if i and method == methods[0]:
            break
        with page.expect_download(timeout=120000) as download:
            pdf.click()
        path = out / (key + '-' + method + '.pdf')
        download.value.save_as(path)
        with fitz.open(path) as doc:
            text = compact(''.join(p.get_text() for p in doc))
            for row in rows:
                amount = compact(row.splitlines()[-1])
                assert amount in text, (key, method, amount)
            assert compact(chart.get_attribute('aria-label')) in text
            assert not re.search('NaN|undefined|Infinity', text)
            print(key, method, len(doc), display, flush=True)
    button('분석 저장').click()
    page.get_by_text('보관함에 저장했어요.', exact=True).wait_for()
    page.get_by_role('link', name='내 분석 열기', exact=True).last.click()
    button('분석 다시 열기').click()
    pdf.wait_for()
    assert first == page.locator('#q-title').inner_text()
    assert chart.locator('li').all_inner_texts() == rows
    assert not errors, errors
    context.close()


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path='/usr/bin/chromium')
    for c, edited, w in [('005930', False, 390), ('005930', True, 320),
                         ('000080', False, 768), ('342870', False, 1280), ('123010', False, 390)]:
        if len(sys.argv) == 3 or c in sys.argv[3:]:
            exercise(browser, c, edited, w)
    browser.close()
