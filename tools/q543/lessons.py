"""Run against a personal loopback preview, synthetic data in isolated browsers only."""
import json
import sys
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import expect, sync_playwright


def check(browser, url, demo, out):
    assert all(urlparse(u).hostname == '127.0.0.1' for u in [url, demo])
    failures = []
    prefix = 'naru-method-lesson-v2:'
    catalog = json.loads(Path('landing/lib/active-catalog.json').read_bytes())
    context = browser.new_context(viewport=dict(width=390,height=844),reduced_motion='reduce')

    def guard(route):
        req = route.request
        if req.method != 'GET':
            failures.append(req.method)
        if req.method == 'GET' and req.url.startswith((url,demo)):
            route.continue_()
        else:
            route.abort()

    context.route('**/*',guard)
    page = context.new_page()
    page.on('pageerror',lambda e:failures.append(str(e)))
    page.set_default_timeout(20000)
    def fits():
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
    def btn(name):
        return page.get_by_role('button',name=name,exact=True)
    def panel(id):
        return page.locator('[data-method-lesson="'+id+'"]')
    def seen(id):
        return page.evaluate('k=>localStorage.getItem(k)',prefix+id)
    def intro(code):
        page.goto('about:blank')
        page.goto(url+'analyze/#'+('ss' if code=='005930' else 'd'+code))
        btn('답하러 가기').first.click()
        study=json.loads((Path('landing/public/engine/studies')/(code+'-'+catalog[code]['digest']+'.json')).read_bytes())
        for i,q in enumerate(study['questions']):
            page.get_by_role('group',name=q['question'],exact=True).locator('button').nth(2).click()
            btn('다음 질문' if i+1<len(study['questions']) else '내 전망 보기').click()
        panel('pbr').wait_for()
    def change(id):
        control=page.locator('#method-'+id)
        if not control.is_visible():
            page.get_by_text('다른 평가법으로 보기',exact=True).click()
        control.click()
        page.locator('button[aria-pressed=true] #method-'+id).wait_for(state='attached')
        panel(id).wait_for()
    page.goto(demo)
    expect(page.locator('.card b')).to_have_text(['11건','9건','4건','2건'])
    page.locator('#company').select_option(label='가상제과 · 000001')
    expect(page.locator('.card b').first).to_have_text('7건')
    page.locator('#flow').click()
    fits()
    print('Offline dashboard OK',flush=True)
    page.goto(url+'analyze/#learn')
    cards=page.locator('[data-method-lesson]')
    expect(cards).to_have_count(16)
    for width in [320,390,768,1280]:
        page.set_viewport_size(dict(width=width,height=850))
        page.evaluate('px=>document.documentElement.style.fontSize=px', '200%' if width==390 else '')
        for card in cards.all():
            summary=card.locator('summary')
            summary.click()
            expect(card.locator('[data-lesson-math]')).to_be_visible()
            choices=card.get_by_role('button')
            expect(choices).to_have_count(3)
            for choice in choices.all():
                choice.click()
                expect(choice).to_have_attribute('aria-pressed','true')
                assert card.locator('[aria-live]').inner_text().endswith(choice.locator('strong').inner_text())
                fits()
            summary.click()
    assert not page.evaluate('p=>Object.keys(localStorage).some(k=>k.startsWith(p))',prefix)
    print('All 16 manual lessons OK at 320, 390 (200%), 768, 1280',flush=True)
    page.set_viewport_size(dict(width=390,height=844))
    intro('005930')
    lesson=panel('pbr')
    expect(lesson).to_have_attribute('open','')
    lesson.locator('[data-lesson-math]').evaluate("el=>el.scrollIntoView({block:'center'})")
    page.wait_for_timeout(350)
    fits()
    page.screenshot(path=out/'pbr-390.png')
    btn('비교기업 고르기').click()
    btn('건너뛰기').last.click()
    btn('상세 리포트 PDF 받기').wait_for()
    assert seen('pbr')=='1' and not seen('dcf')
    expect(lesson.locator('summary')).to_contain_text('다시 배우기')
    expect(lesson.locator('[data-lesson-math]')).not_to_be_visible()
    lesson.locator('summary').click()
    expect(lesson.locator('[data-lesson-math]')).to_be_visible()
    lesson.locator('summary').click()
    change('dcf')
    expect(page.get_by_text('평가법과 비교 기준 자세히 보기',exact=True)).to_have_count(0)
    expect(page.get_by_text('이 평가법을 추천하는 이유',exact=True)).to_have_count(0)
    expect(panel('dcf')).to_have_attribute('open','')
    panel('dcf').locator('summary').click()
    page.wait_for_function('k=>localStorage.getItem(k)==="1"',arg=prefix+'dcf')
    change('pbr')
    expect(lesson.locator('[data-lesson-math]')).not_to_be_visible()
    expect(page.locator('#q-title')).to_contain_text('177,229원')
    survey=page.locator('#hard-question')
    survey.select_option('none')
    expect(btn('동의하고 나루에 보내기')).to_have_count(0)
    page.reload()
    expect(survey).to_have_value('none',timeout=15000)
    intro('123010')
    page.wait_for_timeout(350)
    expect(lesson.locator('[data-lesson-math]')).not_to_be_visible()
    assert seen('pbr')=='1' and not failures, failures
    print('PBR visible → remembered → reopen → first DCF → PBR restored, local survey reload, other company and zero POST OK')
    context.close()


if __name__=='__main__':
    out=Path(sys.argv[3])
    out.mkdir(parents=True,exist_ok=True)
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path='/usr/bin/chromium')
        check(browser,sys.argv[1].rstrip('/')+'/',sys.argv[2],out)
        browser.close()
