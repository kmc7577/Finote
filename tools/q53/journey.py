"""Exercise transitions which the one-pass matrix does not cover."""
import json, sys, re
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
import fitz

url=sys.argv[1].rstrip('/')+'/'
out=Path(sys.argv[2])
expect.set_options(timeout=18000)
results={}
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path='/usr/bin/chromium',headless=True)
    page=browser.new_page(viewport=dict(width=390,height=844),reduced_motion='reduce')
    page.set_default_timeout(18000)
    page.route('**/*', lambda r:r.continue_() if r.request.url.startswith(url) else r.abort())
    errors=[]
    page.on('pageerror',lambda exc:errors.append(str(exc)))
    def btn(name):
        return page.get_by_role('button',name=name,exact=True)
    def start(count,first=3):
        btn('답하러 가기').click()
        for i in range(count):
            page.get_by_role('group').first.locator('button').nth(first if i==0 else 2).click()
            btn('다음 질문' if i<count-1 else '내 전망 보기').click()
    def peer(n):
        page.get_by_role('group',name='비교기업 선택').locator('button').nth(n).click()
        pdf.wait_for()
    title=page.locator('#q-title')
    pdf=btn('상세 리포트 PDF 받기')
    memo=page.locator('textarea:visible').last
    page.goto(url+'analyze/')
    for name,code in [('초코파이','d271560'),('불닭','d003230'),('갤럭시','ss')]:
        page.locator('#company-search').fill(name)
        result=page.locator('a[href="#'+code+'"]').first
        expect(result).to_be_visible()
        results[name]=code
    result.click()
    page.locator('details[aria-label="분석 범위"] summary').click()
    page.locator('a[href="#study/ss"]').click()
    expect(page.locator('details[aria-label="분석 범위"] summary')).to_contain_text('스마트폰 실적')
    start(6)
    btn('비교기업 고르기').click()
    peer(0)
    original=title.inner_text()
    memo.fill('QA-local')
    page.locator('#impact-list summary').first.click()
    edits=page.locator('#impact-list select')
    question=edits.locator('visible=true').first.get_attribute('aria-label')
    change=page.get_by_label(question,exact=True)
    change.select_option(index=0)
    expect(title).not_to_have_text(original)
    change.select_option(index=3)
    expect(title).to_have_text(original)
    expect(memo).to_have_value('QA-local')
    page.get_by_text('평가법과 비교 기준 자세히 보기',exact=True).click()
    btn('비교기업 다시 고르기').click()
    peer(1)
    expect(title).not_to_have_text(original)
    expect(memo).to_have_value('QA-local')
    results['reversible']=original
    results['peer2']=title.inner_text()
    page.goto(url+'analyze/#classic/ss')
    expect(page.locator('details[aria-label="분석 범위"] summary')).to_contain_text('구매자 수')
    btn('답하러 가기').click()
    expect(page.locator('[role=group] [aria-pressed=true]')).to_have_count(0)
    page.goto(url+'analyze/#d471820')
    expect(title).to_contain_text('셀로맥스')
    start(4)
    btn('분석 결과 보기').click()
    pdf.wait_for()
    results['held']=title.inner_text()
    page.get_by_text('다른 평가법으로 보기',exact=True).click()
    methods=page.get_by_role('group',name='평가법')
    print(methods.inner_text(),flush=True)
    methods.get_by_role('button',name=re.compile('DCF|현금흐름')).first.click()
    expect(title).to_contain_text('예상 한 주 가치')
    results['alternate']=title.inner_text()
    with page.expect_download(timeout=45000) as dl:
        pdf.click()
    download=dl.value
    with fitz.open(download.path(),filetype='pdf') as doc:
        assert re.search(r'[0-9,]+원',results['alternate']).group(0) in ''.join(p.get_text() for p in doc)
    download.save_as(out/'browser'/'471820-alternate.pdf')
    btn('분석 저장').click()
    page.get_by_text('보관함에 저장했어요.',exact=True).wait_for()
    page.get_by_role('link',name='내 분석 열기',exact=True).last.click()
    btn('분석 다시 열기').click()
    expect(title).to_have_text(results['alternate'])
    assert not errors,errors
    print(results)
    (out/'journey.json').write_text(json.dumps(results,ensure_ascii=False,indent=2))
    browser.close()
